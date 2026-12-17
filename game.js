(() => {
  'use strict';

  // =========================================================
  // 1. 常量与全 8 角色模板定义（严格对照《基础设定 v0.2》）
  // =========================================================
  const SETTINGS_STORAGE_KEY = 'ai_isekai_settings_v2';
  const AI_DIFF_STORAGE_KEY = 'ai_isekai_diff_v1';
  const MAX_LOG_ITEMS = 300;

  const AI_DIFFICULTIES = Object.freeze({
    easy: {
      key: 'easy',
      label: '🌱 轻松',
      short: '轻松',
      desc: '新手试手：偏保守随性，高频普攻、目标较随机，不刻意算斩杀或集火，适合熟悉规则。'
    },
    normal: {
      key: 'normal',
      label: '⚔️ 标准',
      short: '标准',
      desc: '常规战术：懂得基础技能释放、保护残血与常见连招，保留适度随机性，适合日常对局。'
    },
    hard: {
      key: 'hard',
      label: '🔥 困难',
      short: '困难',
      desc: '精算协同：同阵营伤害账本集火不溢出、绕开格挡/躲闪并派低伤破防、先制嘲讽护核与诅咒集火。'
    },
    master: {
      key: 'master',
      label: '👑 大师',
      short: '大师',
      desc: '读牌博弈：在精算协同上叠加历史习惯记忆与已交技能追踪，反制骑士孤勇与秒学徒诱发小闪电反噬（绝不偷看暗牌）。'
    }
  });

  const DEFAULT_SETTINGS = Object.freeze({
    rounding: 'ceil',
    tieBreaker: 'alternate',
    tauntLimit: 1,
    trainingScope: 'self',
    mountOrder: 'wolf_first',
    maxCost: 16
  });

  const UNIT_TEMPLATES = {
    swordsman: {
      key: 'swordsman',
      name: '剑士',
      factionTag: '人类阵营',
      factionKey: 'human',
      roleTag: '成长爆发',
      cost: 3,
      avatar: '⚔️',
      maxHp: 20,
      atk: 3,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '训练',
      passiveDesc: '每战斗一回合结束，人类士兵的基础攻击 +1',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'block',
          name: '一技能 · 格挡',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'self',
          shortDesc: (u) => `防御下一次敌方单次攻击，减伤 ${fmtNum(u.atk * 3)} (300% 攻击)`
        },
        {
          id: 'heavy_strike',
          name: '二技能 · 重击',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 3.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk * 3)} (300% 攻击) 爆发伤害`
        }
      ]
    },

    shieldbearer: {
      key: 'shieldbearer',
      name: '盾卫',
      factionTag: '人类阵营',
      factionKey: 'human',
      roleTag: '先制护盾',
      cost: 3,
      avatar: '🛡️',
      maxHp: 30,
      atk: 3,
      maxAp: 2,
      spd: 4,
      dodge: 0,
      passiveName: '坚韧',
      passiveDesc: '受到的所有单次伤害固定 -1（优先级高于护盾与生命）',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'guard',
          name: '一技能 · 守卫',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'ally_single',
          shortDesc: (u) => `为自身或队友叠加 ${fmtNum(u.atk * 2)} (200% 攻击) 永久护盾`
        },
        {
          id: 'taunt',
          name: '二技能 · 嘲讽',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_multi_2',
          attackDodge: 1,
          multiplier: 0.5,
          shortDesc: (u) =>
            `先制优先结算：对至多 2 敌造成 ${fmtNum(calcScaledDamage(u.atk, 0.5))} (50% 攻击) 伤害，命中后当轮及本回合剩余轮次立即强行改向锁定自己`
        }
      ]
    },

    mage_apprentice: {
      key: 'mage_apprentice',
      name: '魔法学徒',
      factionTag: '人类阵营',
      factionKey: 'human',
      roleTag: '延迟法核',
      cost: 4,
      avatar: '🪄',
      maxHp: 20,
      atk: 4,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '不靠谱的魔法',
      passiveDesc: '使用技能时 1/3 不耗攻速、1/3 正常、1/3 失效（消耗技能次数但不消耗攻速）',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `稳定普攻（不触发不靠谱被动）：造成 ${fmtNum(u.atk)} 伤害`
        },
        {
          id: 'magic_ball',
          name: '一技能 · 魔法球',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 2.0,
          shortDesc: (u) => `造成 ${fmtNum(u.atk * 2)} (200% 攻击) 伤害，并使目标本回合移速 -2`
        },
        {
          id: 'mini_lightning',
          name: '二技能 · 小闪电',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 4.0,
          shortDesc: (u) =>
            `下回合初移速+∞降雷：${fmtNum(u.atk * 4)} (400% 快照攻) 伤害 + 攻速 -2；若双方其一提前阵亡则随机反噬己方`
        }
      ]
    },

    knight: {
      key: 'knight',
      name: '骑士',
      factionTag: '人类阵营',
      factionKey: 'human',
      roleTag: '极速连斩',
      cost: 6,
      avatar: '🐎',
      maxHp: 35,
      atk: 4,
      maxAp: 3,
      spd: 7,
      dodge: 0,
      passiveName: '孤勇',
      passiveDesc: '己方仅剩骑士 1 人时固有攻/攻速/移速各 +1，且任意攻击命中回血 2（满血 100% 溢出为护盾）',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) =>
            u.windChaserThisRound
              ? `单体造成 ${fmtNum(u.atk)}（打更慢敌人享逐风基数 +2 → ${fmtNum(u.atk + 2)}）伤害`
              : `单体造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'wind_chaser',
          name: '一技能 · 逐风',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'self',
          shortDesc: (u) => `本回合内攻击移速低于自身(${getEffectiveSpd(u)})的敌人时，基础攻击基数 +2（参与百分比倍率计算）`
        },
        {
          id: 'pursuit',
          name: '二技能 · 追击',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 3.0,
          shortDesc: (u) => {
            const base = u.atk;
            const windBase = u.windChaserThisRound ? base + 2 : base;
            return `300% 单体(${fmtNum(base * 3)}${u.windChaserThisRound ? `/逐风${fmtNum(windBase * 3)}` : ''})；斩杀后随机 200% 追击，再斩杀随机 100% 追击（至多 3 段）`;
          }
        }
      ]
    },

    goblin: {
      key: 'goblin',
      name: '哥布林',
      factionTag: '哥布林阵营',
      factionKey: 'goblin',
      roleTag: '高机动偷上限',
      cost: 2,
      avatar: '👺',
      maxHp: 15,
      atk: 2,
      maxAp: 4,
      spd: 6,
      dodge: 0,
      passiveName: '侵略',
      passiveDesc: '本回合只要让敌方生命减少，下回合初目标生命上限 -2、自身 +2（多只可叠加）',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk)} (100% 攻击) 伤害（破血可触发侵略）`
        },
        {
          id: 'evade',
          name: '一技能 · 躲闪',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'self',
          shortDesc: () => '下一次受击躲避值变为 2（可闪避普通攻击，骑乘中不可用）'
        },
        {
          id: 'assassinate',
          name: '二技能 · 暗杀',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 2,
          multiplier: 2.0,
          shortDesc: (u) => `造成 ${fmtNum(u.atk * 2)} (200% 攻击) 伤害，攻击躲闪值 2（可击穿躲闪）`
        }
      ]
    },

    goblin_shaman: {
      key: 'goblin_shaman',
      name: '哥布林萨满',
      factionTag: '哥布林阵营',
      factionKey: 'goblin',
      roleTag: '诅咒控场召唤',
      cost: 4,
      avatar: '🔮',
      maxHp: 15,
      atk: 3,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '哥布林魔法',
      passiveDesc: '开局公开标记 1 名敌方角色，其阵亡后下一回合初为我方召唤 1 名「哥布林」',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'curse_magic',
          name: '一技能 · 诅咒魔法',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 2.0,
          shortDesc: (u) =>
            `造成 ${fmtNum(u.atk * 2)} (200% 攻击) 伤害；本回合内目标后续每受一次命中攻击生命上限 -1（单次最多 -4，多回合可叠加）`
        },
        {
          id: 'chaos_magic',
          name: '二技能 · 混乱魔法',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) =>
            `造成 ${fmtNum(u.atk)} (100% 攻击) 伤害；强迫目标下次行动随机普攻含自身在内的己方单位（可跨回合）`
        }
      ]
    },

    wolf: {
      key: 'wolf',
      name: '座狼',
      factionTag: '哥布林阵营',
      factionKey: 'goblin',
      roleTag: '狼骑突袭',
      cost: 3,
      avatar: '🐺',
      maxHp: 20,
      atk: 3,
      maxAp: 2,
      spd: 6,
      dodge: 0,
      passiveName: '骑乘',
      passiveDesc: '第一回合可选 1 名哥布林或哥布林萨满合体（骑手攻速降为 2，伤害/负面全由座狼承担）',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'bloodthirst',
          name: '一技能 · 嗜血',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.5,
          injuredMultiplier: 2.5,
          shortDesc: (u) =>
            `造成 ${fmtNum(calcScaledDamage(u.atk, 1.5))} (150%) 伤害；若目标当前生命低于上限则提升至 ${fmtNum(calcScaledDamage(u.atk, 2.5))} (250%)`
        },
        {
          id: 'charge',
          name: '二技能 · 冲锋',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'self',
          shortDesc: (u) => `下一回合移速提升至 150%（${u.spd} → ${Math.round(u.spd * 1.5)}），持续一回合`
        }
      ]
    },

    ogre: {
      key: 'ogre',
      name: '食人魔',
      factionTag: '哥布林阵营',
      factionKey: 'goblin',
      roleTag: '重装吞食',
      cost: 6,
      avatar: '👹',
      maxHp: 50,
      atk: 5,
      maxAp: 3,
      spd: 3,
      dodge: 0,
      passiveName: '吞食',
      passiveDesc: '回合末可吞食 1 名本回合阵亡的任意阵营角色，获其 50% 生命上限（单次最多 +10）',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          isSkill: false,
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'ogre_smash',
          name: '一技能 · 重击',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 3.0,
          shortDesc: (u) => `单体造成 ${fmtNum(u.atk * 3)} (300% 攻击) 毁灭打击`
        }
      ]
    }
  };

  const PRESETS = {
    all_stars: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice', 'knight'],
      red: ['goblin', 'goblin_shaman', 'wolf', 'ogre']
    },
    knight_trial: {
      blue: ['knight', 'shieldbearer'],
      red: ['goblin', 'wolf', 'goblin_shaman']
    },
    shaman_wolf: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice'],
      red: ['wolf', 'goblin_shaman', 'goblin']
    },
    classic: {
      blue: ['swordsman', 'shieldbearer'],
      red: ['swordsman', 'shieldbearer']
    }
  };

  // =========================================================
  // 2. 全局状态、设置持久化与可取消异步基础设施
  // =========================================================
  function loadPersistedSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return {
        rounding: ['ceil', 'floor', 'exact'].includes(parsed.rounding) ? parsed.rounding : DEFAULT_SETTINGS.rounding,
        tieBreaker: ['alternate', 'blue', 'random'].includes(parsed.tieBreaker) ? parsed.tieBreaker : DEFAULT_SETTINGS.tieBreaker,
        tauntLimit: parsed.tauntLimit === 99 ? 99 : 1,
        trainingScope: ['self', 'human_all'].includes(parsed.trainingScope) ? parsed.trainingScope : DEFAULT_SETTINGS.trainingScope,
        mountOrder: ['wolf_first', 'goblin_first'].includes(parsed.mountOrder) ? parsed.mountOrder : DEFAULT_SETTINGS.mountOrder,
        maxCost: [12, 16, 18, 24].includes(Number(parsed.maxCost)) ? Number(parsed.maxCost) : DEFAULT_SETTINGS.maxCost
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function savePersistedSettings(settingsObj) {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsObj));
    } catch {
      // 忽略受限存储错误
    }
  }

  function loadPersistedAiDifficulty() {
    try {
      const saved = localStorage.getItem(AI_DIFF_STORAGE_KEY);
      if (saved && AI_DIFFICULTIES[saved]) return saved;
    } catch {
      // 忽略受限存储
    }
    return 'normal';
  }

  function savePersistedAiDifficulty(diff) {
    try {
      localStorage.setItem(AI_DIFF_STORAGE_KEY, diff);
    } catch {
      // 忽略受限存储
    }
  }

  function getActiveAiDifficulty() {
    if (state.battle && state.battle.aiDifficulty) return state.battle.aiDifficulty;
    return state.aiDifficulty;
  }

  const state = {
    screen: 'draft',
    mode: 'pve',
    aiDifficulty: loadPersistedAiDifficulty(),
    settings: loadPersistedSettings(),
    draft: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice', 'knight'],
      red: ['goblin', 'goblin_shaman', 'wolf', 'ogre']
    },
    draftMask: {
      blue: false,
      red: false
    },
    battle: null
  };

  let battleTokenCounter = 0;
  let isStartingBattle = false;
  let activeModalCancelers = [];
  let stepResolveFn = null;

  function registerModalCanceler(fn) {
    activeModalCancelers.push(fn);
    return () => {
      activeModalCancelers = activeModalCancelers.filter((c) => c !== fn);
    };
  }

  function cancelAllPendingWaiters() {
    const list = [...activeModalCancelers];
    activeModalCancelers = [];
    list.forEach((fn) => {
      try { fn(); } catch { /* ignore */ }
    });
    if (stepResolveFn) {
      const r = stepResolveFn;
      stepResolveFn = null;
      $('btnNextStep').classList.add('hidden');
      r();
    }
  }

  function isBattleValid(token) {
    return Boolean(state.battle && state.battle.token === token && !state.battle.cancelled);
  }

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

  function generateSeed() {
    const num = Math.floor(Math.random() * 0xffffff);
    const label = num.toString(16).toUpperCase().padStart(6, '0');
    return { num, label };
  }

  function battleRand() {
    if (state.battle && typeof state.battle.rng === 'function') {
      return state.battle.rng();
    }
    return Math.random();
  }

  // =========================================================
  // 3. 工具函数与数值规则（局内一律读取规则快照）
  // =========================================================
  const $ = (id) => document.getElementById(id);

  function getActiveSettings() {
    return state.battle ? state.battle.settings : state.settings;
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function fmtNum(val) {
    if (Number.isInteger(val)) return String(val);
    return String(Math.round(val * 10) / 10);
  }

  function calcScaledDamage(atk, multiplier) {
    const raw = atk * multiplier;
    const rounding = getActiveSettings().rounding;
    if (rounding === 'ceil') return Math.ceil(raw);
    if (rounding === 'floor') return Math.floor(raw);
    return Math.round(raw * 10) / 10;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function getAnimDelay(baseMs) {
    if (prefersReducedMotion()) return Math.min(80, baseMs);
    return $('chkFastAnim').checked ? Math.round(baseMs * 0.35) : baseMs;
  }

  function waitResolutionStep(baseMs, token) {
    if (!isBattleValid(token)) return Promise.resolve();
    if ($('chkStepMode').checked) {
      return new Promise((resolve) => {
        const nextBtn = $('btnNextStep');
        nextBtn.classList.remove('hidden');
        const finish = () => {
          stepResolveFn = null;
          nextBtn.classList.add('hidden');
          unregister();
          resolve();
        };
        const unregister = registerModalCanceler(() => {
          stepResolveFn = null;
          nextBtn.classList.add('hidden');
          resolve();
        });
        stepResolveFn = finish;
        nextBtn.onclick = finish;
      });
    }
    return sleep(getAnimDelay(baseMs));
  }

  function getSkillLimit(skill) {
    if (skill.id === 'taunt' || skill.id === 'charge') return getActiveSettings().tauntLimit;
    return skill.limitPerRound;
  }

  function getUnitById(id) {
    if (!state.battle || !id) return null;
    return state.battle.units.find((u) => u.id === id) || null;
  }

  function getAliveUnits(side = null) {
    if (!state.battle) return [];
    return state.battle.units.filter((u) => u.alive && (!side || u.side === side));
  }

  function getFieldUnits(side = null) {
    if (!state.battle) return [];
    return state.battle.units.filter((u) => u.mountedOnId === null && (!side || u.side === side));
  }

  function getAliveFieldUnits(side = null) {
    return getFieldUnits(side).filter((u) => u.alive);
  }

  function getRequiredPlanActors(side = null) {
    const actors = [];
    getAliveFieldUnits(side).forEach((u) => {
      if (u.ap > 0) actors.push(u);
      if (u.riderId) {
        const rider = getUnitById(u.riderId);
        if (rider && rider.alive && rider.ap > 0) {
          actors.push(rider);
        }
      }
    });
    return actors;
  }

  function getEffectiveSpd(unit) {
    const base = Math.round(unit.spd * unit.spdMultThisRound) + unit.spdModThisRound;
    return Math.max(0, base);
  }

  function getEffectiveDodge(unit) {
    return Math.max(unit.dodge, unit.tempDodge || 0);
  }

  function getActiveTaunter(unit) {
    if (!unit.tauntedById) return null;
    const taunter = getUnitById(unit.tauntedById);
    if (!taunter || !taunter.alive || taunter.mountedOnId !== null) {
      unit.tauntedById = null;
      return null;
    }
    return taunter;
  }

  function getSkillDef(unit, skillId) {
    if (skillId === 'confused_attack') {
      return {
        id: 'confused_attack',
        name: '混乱普攻',
        isSkill: false,
        apCost: 1,
        targetType: 'self',
        attackDodge: 1,
        multiplier: 1.0
      };
    }
    return UNIT_TEMPLATES[unit.templateKey].skills.find((s) => s.id === skillId);
  }

  function canUseSkill(unit, skill) {
    if (!unit.alive || unit.ap < skill.apCost) return false;
    if (unit.confused) return false;
    if (unit.mountedOnId && skill.id === 'evade') return false;
    const used = unit.usedSkillsThisRound[skill.id] || 0;
    const limit = getSkillLimit(skill);
    if (used >= limit) return false;
    return true;
  }

  function modifyMaxHp(unit, delta) {
    if (!unit.alive || delta === 0) return;
    if (delta > 0) {
      unit.maxHp = Math.round((unit.maxHp + delta) * 10) / 10;
      unit.hp = Math.round((unit.hp + delta) * 10) / 10;
    } else {
      unit.maxHp = Math.max(0, Math.round((unit.maxHp + delta) * 10) / 10);
      if (unit.hp > unit.maxHp) {
        unit.hp = unit.maxHp;
      }
    }
  }

  /**
   * 骑士被动「孤勇」动态同步：
   * 我方场上仅剩骑士 1 个存活单位时激活固有攻/攻速/移速 +1 及命中回血 2（满血溢盾）
   */
  function refreshLoneHeroStates() {
    if (!state.battle) return;
    ['blue', 'red'].forEach((side) => {
      const aliveSide = getAliveUnits(side);
      const isSolo = aliveSide.length === 1;
      aliveSide.forEach((u) => {
        if (u.templateKey !== 'knight') return;
        if (isSolo && !u.loneHeroActive) {
          u.loneHeroActive = true;
          u.atk += 1;
          u.maxAp += 1;
          u.ap += 1;
          u.spd += 1;
          addLog(
            `🔥 ${u.name} 触发被动「孤勇」！场上仅剩骑士一人，固有攻击+1(${u.atk})、攻速+1(${u.maxAp})、移速+1(${u.spd})，且命中敌人回血 2（满血 100% 溢盾）！`,
            u.side
          );
          spawnFloatText(u.id, '🔥 孤勇觉醒!', 'buff');
        } else if (!isSolo && u.loneHeroActive) {
          u.loneHeroActive = false;
          u.atk = Math.max(1, u.atk - 1);
          u.maxAp = Math.max(1, u.maxAp - 1);
          u.ap = Math.min(u.ap, u.maxAp);
          u.spd = Math.max(1, u.spd - 1);
          addLog(`💨 ${u.name} 因场上出现新友军，暂时退出「孤勇」状态。`, u.side);
        }
      });
    });
  }

  // =========================================================
  // 4. 日志系统（300 条上限 + 兜底复制）
  // =========================================================
  function updateLogCount() {
    $('logCount').textContent = String($('logList').children.length);
  }

  function addLog(text, type = 'normal', formula = '') {
    const list = $('logList');
    const item = document.createElement('div');
    item.className = `log-item ${type}`;
    item.textContent = text;
    if (formula) {
      const f = document.createElement('span');
      f.className = 'log-formula';
      f.textContent = formula;
      item.appendChild(f);
    }
    list.appendChild(item);

    while (list.children.length > MAX_LOG_ITEMS) {
      list.removeChild(list.firstElementChild);
    }
    updateLogCount();
    list.scrollTop = list.scrollHeight;
  }

  async function copyLogsToClipboard() {
    const lines = Array.from(document.querySelectorAll('#logList .log-item')).map((el) =>
      el.innerText.replace(/\n/g, ' | ')
    );
    const text = lines.join('\n');
    let ok = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    $('btnCopyLog').textContent = ok ? '已复制' : '复制失败';
    setTimeout(() => ($('btnCopyLog').textContent = '复制'), 1200);
  }

  // =========================================================
  // 5. 选人界面逻辑 (Draft)
  // =========================================================
  function calcSideCost(side) {
    return state.draft[side].reduce((sum, key) => sum + UNIT_TEMPLATES[key].cost, 0);
  }

  function randomizeDraftSide(side) {
    const maxCost = state.settings.maxCost;
    const keys = Object.keys(UNIT_TEMPLATES);
    const picked = [];
    let remaining = maxCost;

    while (remaining >= 2) {
      const affordable = keys.filter((k) => UNIT_TEMPLATES[k].cost <= remaining);
      if (affordable.length === 0) break;
      const choice = affordable[Math.floor(Math.random() * affordable.length)];
      picked.push(choice);
      remaining -= UNIT_TEMPLATES[choice].cost;
      if (picked.length >= 4 && Math.random() < 0.72) break;
    }

    if (picked.length === 0) picked.push('swordsman');
    state.draft[side] = picked;
    renderDraft();
  }

  function renderDraft() {
    const isPvp = state.mode === 'pvp';
    const blindOn = isPvp && $('chkPvpBlindDraft').checked;
    const diffInfo = AI_DIFFICULTIES[state.aiDifficulty] || AI_DIFFICULTIES.normal;

    $('aiDifficultyBar').classList.toggle('hidden', isPvp);
    $('aiDiffDesc').textContent = diffInfo.desc;
    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === state.aiDifficulty);
    });

    $('blueMaxCost').textContent = state.settings.maxCost;
    $('redMaxCost').textContent = state.settings.maxCost;
    $('redSideTitle').textContent = isPvp ? '红方阵营（玩家二）' : `敌方 AI 阵容 · ${diffInfo.label}`;
    $('redSelectedTitle').textContent = isPvp ? '已选出战单位（点击移除）' : '已选对手单位（点击移除）';
    $('btnRandomRed').textContent = isPvp ? '🎲 随机' : '🎲 随机对手';

    $('pvpBlindDraftWrap').classList.toggle('hidden', !isPvp);
    $('btnToggleBlueMask').classList.toggle('hidden', !blindOn);
    $('btnToggleRedMask').classList.toggle('hidden', !blindOn);

    ['blue', 'red'].forEach((side) => {
      const cost = calcSideCost(side);
      const masked = blindOn && state.draftMask[side];
      $(`${side}Cost`).textContent = masked ? '?' : cost;

      const poolEl = $(`${side}Pool`);
      poolEl.innerHTML = '';

      const groups = [
        { key: 'human', label: '🏰 人类阵营（4 角色）' },
        { key: 'goblin', label: '🌲 哥布林阵营（4 角色）' }
      ];

      groups.forEach((grp) => {
        const gLabel = document.createElement('div');
        gLabel.className = 'faction-group-label';
        gLabel.textContent = grp.label;
        poolEl.appendChild(gLabel);

        Object.values(UNIT_TEMPLATES)
          .filter((t) => t.factionKey === grp.key)
          .forEach((tpl) => {
            const card = document.createElement('div');
            const canAfford = cost + tpl.cost <= state.settings.maxCost;
            card.className = `template-card ${canAfford ? '' : 'unaffordable'}`;
            card.setAttribute('role', 'button');
            card.setAttribute('tabindex', '0');

            card.innerHTML = `
              <div class="template-top">
                <div class="template-name">
                  <span>${tpl.avatar} ${tpl.name}</span>
                  <span class="template-tag ${tpl.factionKey === 'goblin' ? 'goblin' : ''}">${tpl.factionTag}</span>
                  <span class="template-role">${tpl.roleTag}</span>
                </div>
                <span class="template-cost">${tpl.cost} 费</span>
              </div>
              <div class="template-stats">
                <span>❤️ ${tpl.maxHp}</span>
                <span>⚔️ ${tpl.atk}</span>
                <span>⚡ 攻速 ${tpl.maxAp}</span>
                <span>💨 移速 ${tpl.spd}</span>
              </div>
              <div class="template-skills">
                <div><strong>被动「${tpl.passiveName}」</strong>：${tpl.passiveDesc}</div>
                <div><strong>技能</strong>：${tpl.skills.filter((s) => s.isSkill).map((s) => s.name).join(' / ')}</div>
              </div>
            `;

            const addUnit = () => {
              if (calcSideCost(side) + tpl.cost > state.settings.maxCost) {
                $('draftTip').textContent = `${side === 'blue' ? '蓝方' : '红方'}费用已达上限 (${state.settings.maxCost} 费)，请先移除已有角色或在「规则设置」提高费用上限。`;
                return;
              }
              state.draft[side].push(tpl.key);
              renderDraft();
            };

            card.addEventListener('click', addUnit);
            card.addEventListener('keydown', (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                addUnit();
              }
            });
            poolEl.appendChild(card);
          });
      });

      const selEl = $(`${side}Selected`);
      selEl.innerHTML = '';

      if (masked) {
        const maskDiv = document.createElement('div');
        maskDiv.className = 'masked-hint';
        maskDiv.textContent = `🔒 已隐蔽选中 ${state.draft[side].length} 名单位（点击上方「显示/遮盖」可切换查看）`;
        selEl.appendChild(maskDiv);
      } else if (state.draft[side].length === 0) {
        const empty = document.createElement('span');
        empty.className = 'empty-hint';
        empty.textContent = '尚未选择角色，点击上方角色卡添加';
        selEl.appendChild(empty);
      } else {
        state.draft[side].forEach((key, idx) => {
          const tpl = UNIT_TEMPLATES[key];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'selected-chip';
          chip.innerHTML = `${tpl.avatar} ${tpl.name} #${idx + 1} <span>✕</span>`;
          chip.addEventListener('click', () => {
            state.draft[side].splice(idx, 1);
            renderDraft();
          });
          selEl.appendChild(chip);
        });
      }
    });

    const ready = state.draft.blue.length > 0 && state.draft.red.length > 0;
    $('btnStartBattle').disabled = !ready || isStartingBattle;
    $('draftTip').textContent = ready
      ? `蓝方 ${state.draft.blue.length} 人${blindOn && state.draftMask.blue ? '' : ` (${calcSideCost('blue')}费)`} vs 红方 ${state.draft.red.length} 人${blindOn && state.draftMask.red ? '' : ` (${calcSideCost('red')}费)`} · 模式：${isPvp ? '双人暗牌热座 PvP' : `人机 PvE（${diffInfo.label}）`}`
      : '请确保蓝方与红方各自至少选择 1 名出战角色。';
  }

  // =========================================================
  // 6. 战斗初始化、骑乘编组、萨满开局标记与 PvP 幕布
  // =========================================================
  function createUnitInstance(templateKey, side, indexInSide, sameTypeCount, customSuffix = null) {
    const tpl = UNIT_TEMPLATES[templateKey];
    const sideLabel = side === 'blue' ? '蓝' : '红';
    const suffix = customSuffix !== null ? ` ${customSuffix}` : sameTypeCount > 1 ? ` ${indexInSide}` : '';
    return {
      id: `${side}_${templateKey}_${indexInSide}_${battleTokenCounter}_${Math.floor(Math.random() * 1e4)}`,
      templateKey,
      side,
      name: `${sideLabel}·${tpl.name}${suffix}`,
      shortName: `${tpl.name}${suffix}`,
      factionTag: tpl.factionTag,
      factionKey: tpl.factionKey,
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
      curses: [], // { remaining: 4, casterId }
      confused: false,
      goblinMarkList: [], // { shamanSide, shamanName }
      trainingStacks: 0,
      devourStacks: 0,
      aggressionStacks: 0,
      riderId: null,
      mountedOnId: null,
      usedSkillsThisRound: {},
      alive: true,
      devoured: false,
      stats: { dmgDealt: 0, dmgBlocked: 0, kills: 0 }
    };
  }

  function showConfirmModal(title, desc) {
    return new Promise((resolve) => {
      $('confirmTitle').textContent = title;
      $('confirmDesc').textContent = desc;
      const modal = $('confirmModal');
      const finish = (val) => {
        modal.classList.add('hidden');
        $('btnConfirmOk').onclick = null;
        $('btnConfirmCancel').onclick = null;
        $('btnConfirmClose').onclick = null;
        resolve(val);
      };
      $('btnConfirmOk').onclick = () => finish(true);
      $('btnConfirmCancel').onclick = () => finish(false);
      $('btnConfirmClose').onclick = () => finish(false);
      modal.classList.remove('hidden');
      $('btnConfirmOk').focus();
    });
  }

  function waitPvpCurtain(icon, title, desc, btnText, token) {
    if (!isBattleValid(token)) return Promise.resolve(false);
    return new Promise((resolve) => {
      $('curtainIcon').textContent = icon;
      $('curtainTitle').textContent = title;
      $('curtainDesc').textContent = desc;
      $('btnCurtainContinue').textContent = btnText;

      const modal = $('pvpCurtain');
      const finish = (ok) => {
        modal.classList.add('hidden');
        $('btnCurtainContinue').onclick = null;
        unregister();
        resolve(ok);
      };
      const unregister = registerModalCanceler(() => {
        modal.classList.add('hidden');
        $('btnCurtainContinue').onclick = null;
        resolve(false);
      });

      $('btnCurtainContinue').onclick = () => finish(true);
      modal.classList.remove('hidden');
      $('btnCurtainContinue').focus();
    });
  }

  async function startBattle() {
    if (isStartingBattle) return;
    isStartingBattle = true;
    $('btnStartBattle').disabled = true;

    try {
      cancelAllPendingWaiters();
      if (state.battle) {
        state.battle.cancelled = true;
      }

      battleTokenCounter += 1;
      const token = battleTokenCounter;
      const seed = generateSeed();
      const settingsSnapshot = { ...state.settings };
      const diffSnapshot = state.aiDifficulty;
      const diffInfo = AI_DIFFICULTIES[diffSnapshot] || AI_DIFFICULTIES.normal;

      const units = [];
      ['blue', 'red'].forEach((side) => {
        const counts = {};
        state.draft[side].forEach((k) => {
          counts[k] = (counts[k] || 0) + 1;
        });
        const seen = {};
        state.draft[side].forEach((k) => {
          seen[k] = (seen[k] || 0) + 1;
          units.push(createUnitInstance(k, side, seen[k], counts[k]));
        });
      });

      state.screen = 'battle';
      state.battle = {
        token,
        cancelled: false,
        seedLabel: seed.label,
        rng: createSeededRng(seed.num),
        settings: settingsSnapshot,
        aiDifficulty: diffSnapshot,
        aiMemory: {
          bluePhase1Bursts: 0,
          bluePhase1Checks: 0,
          blueTargetHits: {}
        },
        units,
        round: 1,
        phase: 1,
        tieFirstSide: 'blue',
        stage: 'setup_mount',
        actingUnitId: null,
        actingTargetIds: [],
        actingTargetKind: null,
        selectedCardId: null,
        selectedActorId: null,
        pendingSkillId: null,
        pendingTargets: [],
        plans: { blue: {}, red: {} },
        planHistory: [],
        lastPhasePlans: { blue: {}, red: {} },
        pendingLightnings: [],
        pendingSummons: [], // { side, summonRound, sourceName }
        aggressionRecords: [],
        fallenThisRound: [],
        summonCounter: 0,
        totalActionsResolved: 0,
        winner: null
      };

      $('blueUnits').innerHTML = '';
      $('redUnits').innerHTML = '';

      $('draftPanel').classList.add('hidden');
      $('battleStage').classList.remove('hidden');
      $('timelineBar').classList.remove('hidden');
      $('seedPill').classList.remove('hidden');
      $('seedValue').textContent = seed.label;
      $('victoryModal').classList.add('hidden');
      $('redFactionTitle').textContent = state.mode === 'pve' ? `红方阵营 (AI · ${diffInfo.short})` : '红方阵营 (玩家二)';
      $('logList').innerHTML = '';
      updateLogCount();

      addLog(
        `⚔ 战斗开始！模式：${state.mode === 'pve' ? `人机 PvE（难度：${diffInfo.label}）` : '双人暗牌 PvP'}｜随机种子 #${seed.label}（取整：${roundingLabel()}）`,
        'system'
      );

      // 开局检查孤勇（例如单骑士阵容）
      refreshLoneHeroStates();
      renderBattle();

      const lastHumanSetupSide = await handleFirstRoundSetups(token);
      if (!isBattleValid(token)) return;

      if (state.mode === 'pvp' && lastHumanSetupSide === 'red') {
        const ok = await waitPvpCurtain(
          '🔵',
          '开局编组完成：请交还蓝方暗选',
          '请交由蓝方玩家进行第 1 回合第 1 轮暗选指令。',
          '我是蓝方，开始暗选',
          token
        );
        if (!ok || !isBattleValid(token)) return;
      }

      await beginPhase(token, false);
    } finally {
      isStartingBattle = false;
      $('btnStartBattle').disabled = !(state.draft.blue.length > 0 && state.draft.red.length > 0);
    }
  }

  function applyMount(wolf, rider) {
    wolf.riderId = rider.id;
    rider.mountedOnId = wolf.id;
    rider.maxAp = 2;
    rider.ap = Math.min(rider.ap, 2);
    const forbidNote = rider.templateKey === 'goblin' ? '且禁「躲闪」' : '';
    addLog(
      `🐺 ${wolf.name} 触发被动「骑乘」，与 ${rider.name} 合体为狼骑兵！`,
      wolf.side,
      `移速取座狼(${wolf.spd})｜骑手攻速降为 2 ${forbidNote}｜座狼承担所有伤害与负面效果`
    );
  }

  function dismountRider(wolf) {
    if (!wolf.riderId) return;
    const rider = getUnitById(wolf.riderId);
    wolf.riderId = null;
    if (rider && rider.alive) {
      rider.mountedOnId = null;
      rider.maxAp = rider.baseMaxAp;
      addLog(
        `${rider.avatar} ${wolf.name} 倒下，骑手 ${rider.name} 翻身下马作为独立单位继续参战！（攻速上限恢复至 ${rider.maxAp}）`,
        rider.side
      );
    }
  }

  async function handleFirstRoundSetups(token) {
    let lastHumanSide = null;

    // 1) 座狼第一回合「骑乘」（可选哥布林或哥布林萨满）
    for (const side of ['blue', 'red']) {
      if (!isBattleValid(token)) return lastHumanSide;
      const wolves = getAliveFieldUnits(side).filter((u) => u.templateKey === 'wolf' && !u.riderId);
      if (wolves.length === 0) continue;

      const isAiSide = state.mode === 'pve' && side === 'red';
      if (!isAiSide && state.mode === 'pvp' && lastHumanSide && lastHumanSide !== side) {
        const ok = await waitPvpCurtain(
          '🐺',
          '第一回合骑乘编组：请交由红方玩家',
          '蓝方已完成骑乘编组，请交由红方玩家决定座狼骑乘方案。',
          '我是红方，开始选择',
          token
        );
        if (!ok || !isBattleValid(token)) return lastHumanSide;
      }

      for (const wolf of wolves) {
        if (!isBattleValid(token)) return lastHumanSide;
        const freeRiders = getAliveFieldUnits(side).filter(
          (u) => (u.templateKey === 'goblin' || u.templateKey === 'goblin_shaman') && !u.mountedOnId
        );
        if (freeRiders.length === 0) break;

        if (isAiSide) {
          const aiDiff = getActiveAiDifficulty();
          if (aiDiff === 'easy') {
            if (battleRand() < 0.5) {
              const randRider = freeRiders[Math.floor(battleRand() * freeRiders.length)];
              applyMount(wolf, randRider);
            } else {
              addLog(`🐺 ${wolf.name} 选择本局独立作战（不骑乘）。`, side);
            }
          } else if (aiDiff === 'master') {
            const shaman = freeRiders.find((r) => r.templateKey === 'goblin_shaman');
            if (shaman) {
              applyMount(wolf, shaman);
            } else {
              // 若无萨满，对面爆发高时才让哥布林上狼保命，否则保留独立哥布林 4 攻速打侵略
              const enemyBurst = getAliveFieldUnits('blue').some((e) =>
                ['knight', 'ogre', 'swordsman', 'mage_apprentice'].includes(e.templateKey)
              );
              if (enemyBurst) applyMount(wolf, freeRiders[0]);
              else addLog(`🐺 ${wolf.name} 为保留哥布林 4 攻速机动性，选择独立作战！`, side);
            }
          } else {
            const preferred = freeRiders.find((r) => r.templateKey === 'goblin_shaman') || freeRiders[0];
            applyMount(wolf, preferred);
          }
        } else {
          lastHumanSide = side;
          const picked = await promptMountChoice(wolf, freeRiders, token);
          if (!isBattleValid(token)) return lastHumanSide;
          if (picked) {
            applyMount(wolf, picked);
          } else {
            addLog(`🐺 ${wolf.name} 选择本局独立作战（不骑乘）。`, side);
          }
        }
        renderBattle();
      }
    }

    // 2) 哥布林萨满开局被动「哥布林魔法」公开标记敌方目标（含已骑乘的萨满）
    for (const side of ['blue', 'red']) {
      if (!isBattleValid(token)) return lastHumanSide;
      const shamans = getAliveUnits(side).filter((u) => u.templateKey === 'goblin_shaman');
      if (shamans.length === 0) continue;

      const enemySide = side === 'blue' ? 'red' : 'blue';
      const enemies = getAliveFieldUnits(enemySide);
      if (enemies.length === 0) continue;

      const isAiSide = state.mode === 'pve' && side === 'red';
      if (!isAiSide && state.mode === 'pvp' && lastHumanSide && lastHumanSide !== side) {
        const ok = await waitPvpCurtain(
          '🔮',
          '哥布林魔法开局标记：请交由对应玩家',
          `请交由${side === 'blue' ? '蓝方' : '红方'}玩家为哥布林萨满选择开局标记目标。`,
          `我是${side === 'blue' ? '蓝方' : '红方'}，开始标记`,
          token
        );
        if (!ok || !isBattleValid(token)) return lastHumanSide;
      }

      for (const shaman of shamans) {
        if (!isBattleValid(token)) return lastHumanSide;
        let target = null;
        if (isAiSide) {
          const aiDiff = getActiveAiDifficulty();
          if (aiDiff === 'easy') {
            target = enemies[Math.floor(battleRand() * enemies.length)];
          } else if (aiDiff === 'hard' || aiDiff === 'master') {
            // 困难/大师：优先标记最易先手集火击杀的脆皮核心（避开高防盾卫）
            const scoreMark = (e) => {
              let sc = 45 - e.hp;
              if (e.templateKey === 'mage_apprentice' || e.templateKey === 'goblin_shaman') sc += 14;
              if (e.templateKey === 'swordsman' || e.templateKey === 'goblin') sc += 8;
              if (e.templateKey === 'shieldbearer') sc -= 18;
              if (e.templateKey === 'ogre') sc -= 20;
              return sc;
            };
            target = [...enemies].sort((a, c) => scoreMark(c) - scoreMark(a))[0];
          } else {
            target = [...enemies].sort((a, c) => a.hp - c.hp)[0];
          }
        } else {
          lastHumanSide = side;
          target = await promptShamanMarkChoice(shaman, enemies, token);
          if (!isBattleValid(token)) return lastHumanSide;
        }
        if (target) {
          target.goblinMarkList.push({ shamanSide: shaman.side, shamanName: shaman.name });
          addLog(
            `🔮 ${shaman.name} 发动被动「哥布林魔法」，公开标记了 ${target.name}！（阵亡后下回合初将召唤 1 名哥布林）`,
            shaman.side
          );
          spawnFloatText(target.id, '🔮 哥布林标记', 'magic');
          renderBattle();
        }
      }
    }

    return lastHumanSide;
  }

  function promptMountChoice(wolf, riders, token) {
    if (!isBattleValid(token)) return Promise.resolve(null);
    return new Promise((resolve) => {
      $('mountModalTitle').textContent = `🐺 ${wolf.name} · 第一回合「骑乘」合体选择`;
      const banner = $('mountOwnerBanner');
      if (state.mode === 'pvp') {
        banner.className = `owner-banner ${wolf.side}`;
        banner.textContent = wolf.side === 'blue' ? '🔵 当前归属：蓝方玩家（玩家一）' : '🔴 当前归属：红方玩家（玩家二）';
      } else {
        banner.className = 'owner-banner hidden';
      }

      const list = $('mountChoiceList');
      list.innerHTML = '';

      const finish = (res) => {
        $('mountModal').classList.add('hidden');
        $('btnSkipMount').onclick = null;
        unregister();
        resolve(res);
      };
      const unregister = registerModalCanceler(() => {
        $('mountModal').classList.add('hidden');
        $('btnSkipMount').onclick = null;
        resolve(null);
      });

      riders.forEach((r) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        const extra = r.templateKey === 'goblin' ? '攻速降为2 / 禁躲闪 / 暗杀+侵略' : '攻速降为2 / 诅咒+混乱魔法 / 座狼全额抗伤';
        btn.innerHTML = `
          <div>
            <strong>${r.avatar} 骑乘 ${r.name}</strong>
            <div class="choice-sub">合体协同出手：座狼(攻${wolf.atk}) + ${r.shortName}(攻${r.atk} · ${extra})</div>
          </div>
          <span class="choice-cta">选择合体 →</span>
        `;
        btn.addEventListener('click', () => finish(r));
        list.appendChild(btn);
      });

      $('btnSkipMount').onclick = () => finish(null);
      $('mountModal').classList.remove('hidden');
      const firstBtn = list.querySelector('button');
      if (firstBtn) firstBtn.focus();
    });
  }

  function promptShamanMarkChoice(shaman, enemies, token) {
    if (!isBattleValid(token)) return Promise.resolve(null);
    return new Promise((resolve) => {
      $('markModalTitle').textContent = `🔮 ${shaman.name} · 开局「哥布林魔法」标记`;
      const banner = $('markOwnerBanner');
      if (state.mode === 'pvp') {
        banner.className = `owner-banner ${shaman.side}`;
        banner.textContent = shaman.side === 'blue' ? '🔵 当前归属：蓝方玩家（玩家一）' : '🔴 当前归属：红方玩家（玩家二）';
      } else {
        banner.className = 'owner-banner hidden';
      }

      const list = $('markChoiceList');
      list.innerHTML = '';

      const finish = (res) => {
        $('markModal').classList.add('hidden');
        unregister();
        resolve(res);
      };
      const unregister = registerModalCanceler(() => {
        $('markModal').classList.add('hidden');
        resolve(null);
      });

      enemies.forEach((e) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        btn.innerHTML = `
          <div>
            <strong>${e.avatar} 标记 ${e.name}</strong>
            <div class="choice-sub">❤️ ${fmtNum(e.hp)}/${fmtNum(e.maxHp)} · ⚔️ 攻 ${fmtNum(e.atk)} · 💨 移速 ${getEffectiveSpd(e)}（敌方知晓被标记）</div>
          </div>
          <span class="choice-cta">选择标记 →</span>
        `;
        btn.addEventListener('click', () => finish(e));
        list.appendChild(btn);
      });

      $('markModal').classList.remove('hidden');
      const firstBtn = list.querySelector('button');
      if (firstBtn) firstBtn.focus();
    });
  }

  function promptDevourChoice(ogre, corpses, token) {
    if (!isBattleValid(token)) return Promise.resolve(null);
    return new Promise((resolve) => {
      const maxCap = Math.floor(ogre.initialMaxHp * 0.2);
      $('devourModalTitle').textContent = `🍖 ${ogre.name} 触发被动「吞食」`;
      $('devourModalDesc').textContent =
        `选择 1 名本回合阵亡的角色吞食，获得其 50% 生命上限（单次上限为初始生命上限 20% = +${maxCap}），并同步提升当前生命。`;

      const banner = $('devourOwnerBanner');
      if (state.mode === 'pvp') {
        banner.className = `owner-banner ${ogre.side}`;
        banner.textContent = ogre.side === 'blue' ? '🔵 当前归属：蓝方食人魔（玩家一）' : '🔴 当前归属：红方食人魔（玩家二）';
      } else {
        banner.className = 'owner-banner hidden';
      }

      const list = $('devourChoiceList');
      list.innerHTML = '';

      const finish = (res) => {
        $('devourModal').classList.add('hidden');
        $('btnSkipDevour').onclick = null;
        unregister();
        resolve(res);
      };
      const unregister = registerModalCanceler(() => {
        $('devourModal').classList.add('hidden');
        $('btnSkipDevour').onclick = null;
        resolve(null);
      });

      corpses.forEach((c) => {
        const rawHalf = calcScaledDamage(c.maxHp > 0 ? c.maxHp : c.initialMaxHp, 0.5);
        const gain = Math.min(rawHalf, maxCap);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        btn.innerHTML = `
          <div>
            <strong>${c.avatar} 吞食 ${c.name}</strong>
            <div class="choice-sub">目标生命上限 ${fmtNum(c.maxHp || c.initialMaxHp)} × 50% = ${fmtNum(rawHalf)}（上限 ${maxCap}）</div>
          </div>
          <span class="choice-cta">+ ${fmtNum(gain)} 生命上限</span>
        `;
        btn.addEventListener('click', () => finish({ corpse: c, gain }));
        list.appendChild(btn);
      });

      $('btnSkipDevour').onclick = () => finish(null);
      $('devourModal').classList.remove('hidden');
      const firstBtn = list.querySelector('button');
      if (firstBtn) firstBtn.focus();
    });
  }

  function roundingLabel() {
    const r = getActiveSettings().rounding;
    if (r === 'ceil') return '向上取整';
    if (r === 'floor') return '向下取整';
    return '保留小数';
  }

  function computeTieBreakerSide(round, phase) {
    const tb = getActiveSettings().tieBreaker;
    if (tb === 'blue') return 'blue';
    if (tb === 'random') return battleRand() < 0.5 ? 'blue' : 'red';
    return (round + phase) % 2 === 0 ? 'blue' : 'red';
  }

  function getSortedTurnOrder(fieldUnitsList) {
    const firstSide = state.battle.tieFirstSide;
    return [...fieldUnitsList].sort((a, b) => {
      const spdDiff = getEffectiveSpd(b) - getEffectiveSpd(a);
      if (spdDiff !== 0) return spdDiff;
      if (a.side !== b.side) return a.side === firstSide ? -1 : 1;
      return state.battle.units.indexOf(a) - state.battle.units.indexOf(b);
    });
  }

  // 自动为处于「混乱」状态的单位填入不可更改的混乱行动计划
  function autoFillConfusedActors(side) {
    const b = state.battle;
    getRequiredPlanActors(side).forEach((u) => {
      if (u.confused && !b.plans[side][u.id]) {
        b.plans[side][u.id] = {
          unitId: u.id,
          skillId: 'confused_attack',
          targets: []
        };
      }
    });
  }

  function selectFirstUnplannedForSide(side) {
    const b = state.battle;
    const actors = getRequiredPlanActors(side);
    const next = actors.find((a) => !b.plans[side][a.id]) || actors.find((a) => !a.confused) || actors[0] || null;
    if (!next) {
      b.selectedActorId = null;
      b.selectedCardId = null;
      return;
    }
    b.selectedActorId = next.id;
    b.selectedCardId = next.mountedOnId ? next.mountedOnId : next.id;
  }

  async function beginPhase(token, needPvpBlueCurtain = true) {
    if (!isBattleValid(token)) return;
    const b = state.battle;
    b.tieFirstSide = computeTieBreakerSide(b.round, b.phase);
    b.plans = { blue: {}, red: {} };
    b.planHistory = [];
    b.actingUnitId = null;
    b.actingTargetIds = [];
    b.actingTargetKind = null;
    b.pendingSkillId = null;
    b.pendingTargets = [];

    const blueActors = getRequiredPlanActors('blue');
    const redActors = getRequiredPlanActors('red');

    if (blueActors.length === 0 && redActors.length === 0) {
      addLog(`第 ${b.round} 回合所有存活单位已无剩余攻速，直接进入回合末结算。`, 'round');
      await finishRoundAndStartNext(token);
      return;
    }

    addLog(
      `━━ 第 ${b.round} 回合 · 第 ${b.phase} 轮开始（同移速先手：${b.tieFirstSide === 'blue' ? '蓝方' : '红方'}）━━`,
      'round'
    );

    if (blueActors.length === 0) {
      if (state.mode === 'pve') {
        generateAiPlans();
        addLog('蓝方本轮无剩余攻速，红方独立执行剩余攻速轮次。', 'system');
        await resolvePhase(token);
        return;
      } else {
        b.stage = 'pvp_handoff';
        renderBattle();
        const ok = await waitPvpCurtain(
          '🔴',
          `第 ${b.round} 回合 · 第 ${b.phase} 轮：请交由红方玩家`,
          '蓝方本轮攻速已耗尽，本轮由红方单独暗选并结算。',
          '我是红方，开始暗选',
          token
        );
        if (!ok || !isBattleValid(token)) return;
        b.stage = 'planning_red';
        autoFillConfusedActors('red');
        selectFirstUnplannedForSide('red');
        renderBattle();
        return;
      }
    }

    if (state.mode === 'pvp' && needPvpBlueCurtain) {
      b.stage = 'pvp_handoff';
      renderBattle();
      const ok = await waitPvpCurtain(
        '🔵',
        `第 ${b.round} 回合 · 第 ${b.phase} 轮：请交还蓝方暗选`,
        '上一轮结算已完成。请移交视角给蓝方玩家，红方请回避。',
        '我是蓝方，开始暗选',
        token
      );
      if (!ok || !isBattleValid(token)) return;
    }

    b.stage = 'planning_blue';
    autoFillConfusedActors('blue');
    selectFirstUnplannedForSide('blue');
    renderBattle();
  }

  // =========================================================
  // 7. 玩家指令编排、撤销、沿用上轮与嘲讽合法性校验
  // =========================================================
  function getCurrentPlanningSide() {
    if (!state.battle) return null;
    if (state.battle.stage === 'planning_blue') return 'blue';
    if (state.battle.stage === 'planning_red') return 'red';
    return null;
  }

  function getLegalTargetsForSkill(unit, skill, alreadyPickedIds = []) {
    const enemySide = unit.side === 'blue' ? 'red' : 'blue';
    const enemies = getAliveFieldUnits(enemySide);
    const allies = getAliveFieldUnits(unit.side);
    const taunter = unit.mountedOnId ? null : getActiveTaunter(unit);

    if (skill.targetType === 'self') return [unit.id];
    if (skill.targetType === 'ally_single') return allies.map((a) => a.id);

    if (skill.targetType === 'enemy_single') {
      if (taunter) return [taunter.id];
      return enemies.map((e) => e.id);
    }

    if (skill.targetType === 'enemy_multi_2') {
      const remaining = enemies.filter((e) => !alreadyPickedIds.includes(e.id));
      if (!taunter) return remaining.map((e) => e.id);
      const maxNeed = Math.min(2, enemies.length);
      const hasTaunter = alreadyPickedIds.includes(taunter.id);
      if (!hasTaunter && alreadyPickedIds.length === maxNeed - 1) {
        return [taunter.id];
      }
      return remaining.map((e) => e.id);
    }

    return [];
  }

  function selectSkillForActor(skillId) {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side || !b.selectedActorId) return;

    const actor = getUnitById(b.selectedActorId);
    if (!actor || actor.side !== side || actor.ap <= 0 || actor.confused) return;

    const skill = getSkillDef(actor, skillId);
    if (!skill || !canUseSkill(actor, skill)) return;

    if (skill.targetType === 'self') {
      commitUnitPlan(actor, skill.id, [actor.id]);
      return;
    }

    const legal = getLegalTargetsForSkill(actor, skill, []);
    if (skill.targetType === 'enemy_single' && legal.length === 1) {
      commitUnitPlan(actor, skill.id, [legal[0]]);
      return;
    }

    if (skill.targetType === 'enemy_multi_2' && legal.length <= 1) {
      commitUnitPlan(actor, skill.id, legal);
      return;
    }

    b.pendingSkillId = skill.id;
    b.pendingTargets = [];
    renderBattle();
  }

  function handleUnitCardClick(clickedCardId) {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    const clicked = getUnitById(clickedCardId);
    if (!clicked || !clicked.alive || clicked.mountedOnId !== null) return;

    if (b.pendingSkillId && b.selectedActorId) {
      const actor = getUnitById(b.selectedActorId);
      const skill = getSkillDef(actor, b.pendingSkillId);
      const legalIds = getLegalTargetsForSkill(actor, skill, b.pendingTargets);

      if (legalIds.includes(clickedCardId)) {
        b.pendingTargets.push(clickedCardId);
        const enemySide = actor.side === 'blue' ? 'red' : 'blue';
        const needCount =
          skill.targetType === 'enemy_multi_2'
            ? Math.min(2, getAliveFieldUnits(enemySide).length)
            : 1;

        if (b.pendingTargets.length >= needCount) {
          commitUnitPlan(actor, skill.id, [...b.pendingTargets]);
        } else {
          renderBattle();
        }
        return;
      }

      if (clicked.side === side && skill.targetType !== 'ally_single') {
        selectCardForPlanning(clicked);
        return;
      }
      return;
    }

    if (clicked.side === side) {
      selectCardForPlanning(clicked);
    }
  }

  function selectCardForPlanning(cardUnit) {
    const b = state.battle;
    const rider = cardUnit.riderId ? getUnitById(cardUnit.riderId) : null;
    const wolfCanAct = cardUnit.ap > 0;
    const riderCanAct = Boolean(rider && rider.alive && rider.ap > 0);
    if (!wolfCanAct && !riderCanAct) return;

    b.selectedCardId = cardUnit.id;
    b.pendingSkillId = null;
    b.pendingTargets = [];

    if (wolfCanAct && (!b.plans[cardUnit.side][cardUnit.id] || !riderCanAct)) {
      b.selectedActorId = cardUnit.id;
    } else if (riderCanAct) {
      b.selectedActorId = rider.id;
    } else {
      b.selectedActorId = cardUnit.id;
    }
    renderBattle();
  }

  function commitUnitPlan(actor, skillId, targetIds) {
    const b = state.battle;
    b.plans[actor.side][actor.id] = {
      unitId: actor.id,
      skillId,
      targets: targetIds
    };
    b.planHistory.push({ side: actor.side, unitId: actor.id });
    b.pendingSkillId = null;
    b.pendingTargets = [];

    if (actor.riderId) {
      const rider = getUnitById(actor.riderId);
      if (rider && rider.alive && rider.ap > 0 && !b.plans[actor.side][rider.id]) {
        b.selectedCardId = actor.id;
        b.selectedActorId = rider.id;
        renderBattle();
        return;
      }
    }

    const nextUnplanned = getRequiredPlanActors(actor.side).find((a) => !b.plans[actor.side][a.id]);
    if (nextUnplanned) {
      b.selectedActorId = nextUnplanned.id;
      b.selectedCardId = nextUnplanned.mountedOnId ? nextUnplanned.mountedOnId : nextUnplanned.id;
    }
    renderBattle();
  }

  function undoLastPlan() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;
    while (b.planHistory.length > 0) {
      const last = b.planHistory.pop();
      const u = getUnitById(last.unitId);
      if (last.side === side && b.plans[side][last.unitId] && u && !u.confused) {
        delete b.plans[side][last.unitId];
        if (u.alive && u.ap > 0) {
          b.selectedActorId = u.id;
          b.selectedCardId = u.mountedOnId ? u.mountedOnId : u.id;
        }
        b.pendingSkillId = null;
        b.pendingTargets = [];
        renderBattle();
        return;
      }
    }
  }

  function repeatLastPhasePlans() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;
    const prevMap = b.lastPhasePlans[side] || {};

    getRequiredPlanActors(side).forEach((u) => {
      if (b.plans[side][u.id] || u.confused) return;
      const prev = prevMap[u.id];
      if (!prev || prev.skillId === 'confused_attack') return;
      let skill = getSkillDef(u, prev.skillId);
      if (!skill || !canUseSkill(u, skill)) {
        skill = getSkillDef(u, 'basic_attack');
      }
      if (!skill || !canUseSkill(u, skill)) return;

      const legal = getLegalTargetsForSkill(u, skill, []);
      if (legal.length === 0) return;

      if (skill.targetType === 'self') {
        b.plans[side][u.id] = { unitId: u.id, skillId: skill.id, targets: [u.id] };
        b.planHistory.push({ side, unitId: u.id });
        return;
      }

      const validPrevTargets = prev.targets.filter((tid) => legal.includes(tid));
      if (skill.targetType === 'enemy_multi_2') {
        const enemySide = u.side === 'blue' ? 'red' : 'blue';
        const need = Math.min(2, getAliveFieldUnits(enemySide).length);
        const picked = [...validPrevTargets];
        for (const cand of legal) {
          if (picked.length >= need) break;
          if (!picked.includes(cand)) picked.push(cand);
        }
        if (picked.length > 0) {
          b.plans[side][u.id] = { unitId: u.id, skillId: skill.id, targets: picked.slice(0, need) };
          b.planHistory.push({ side, unitId: u.id });
        }
      } else {
        const chosen = validPrevTargets[0] || legal[0];
        b.plans[side][u.id] = { unitId: u.id, skillId: skill.id, targets: [chosen] };
        b.planHistory.push({ side, unitId: u.id });
      }
    });

    b.pendingSkillId = null;
    b.pendingTargets = [];
    selectFirstUnplannedForSide(side);
    renderBattle();
  }

  function autoFillBasicAttacks() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    getRequiredPlanActors(side).forEach((u) => {
      if (b.plans[side][u.id] || u.confused) return;
      const basic = getSkillDef(u, 'basic_attack');
      const legal = getLegalTargetsForSkill(u, basic, []);
      if (legal.length > 0) {
        b.plans[side][u.id] = {
          unitId: u.id,
          skillId: 'basic_attack',
          targets: [legal[0]]
        };
        b.planHistory.push({ side, unitId: u.id });
      }
    });
    b.pendingSkillId = null;
    b.pendingTargets = [];
    renderBattle();
  }

  function clearCurrentSidePlans() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;
    b.plans[side] = {};
    b.planHistory = b.planHistory.filter((h) => h.side !== side);
    autoFillConfusedActors(side);
    b.pendingSkillId = null;
    b.pendingTargets = [];
    selectFirstUnplannedForSide(side);
    renderBattle();
  }

  async function handleCommitSide() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!b || !side) return;

    const token = b.token;
    const required = getRequiredPlanActors(side);
    const plannedCount = required.filter((u) => Boolean(b.plans[side][u.id])).length;
    if (plannedCount < required.length) return;

    if (side === 'blue') {
      const redActors = getRequiredPlanActors('red');
      if (redActors.length === 0) {
        await resolvePhase(token);
        return;
      }

      if (state.mode === 'pve') {
        generateAiPlans();
        await resolvePhase(token);
      } else {
        b.stage = 'pvp_handoff';
        b.selectedCardId = null;
        b.selectedActorId = null;
        b.pendingSkillId = null;
        b.pendingTargets = [];
        renderBattle();
        const ok = await waitPvpCurtain(
          '🔴',
          `第 ${b.round} 回合 · 第 ${b.phase} 轮：蓝方已暗选完毕`,
          '蓝方指令现已隐藏。请交由红方玩家进行本轮暗选，双方锁定后将同时揭晓并按先制与移速结算！',
          '我是红方，开始暗选',
          token
        );
        if (!ok || !isBattleValid(token)) return;
        b.stage = 'planning_red';
        autoFillConfusedActors('red');
        selectFirstUnplannedForSide('red');
        renderBattle();
      }
    } else {
      await resolvePhase(token);
    }
  }

  // =========================================================
  // 8. 全 8 角色四档难度 AI 决策（轻松 / 标准 / 困难 / 大师 · 绝不偷看暗牌）
  // =========================================================
  function aiEstimateDamage(attacker, target, mult, attackDodge = 1, ignoreBlock = false) {
    if (attackDodge < getEffectiveDodge(target)) return 0;
    let baseAtk = attacker.atk;
    if (
      attacker.templateKey === 'knight' &&
      attacker.windChaserThisRound &&
      getEffectiveSpd(target) < getEffectiveSpd(attacker)
    ) {
      baseAtk += 2;
    }
    let dmg = calcScaledDamage(baseAtk, mult);
    if (target.blockActive && !ignoreBlock) {
      dmg = Math.max(0, dmg - target.atk * 3);
    }
    if (target.templateKey === 'shieldbearer' && dmg > 0) {
      dmg = Math.max(0, dmg - 1);
    }
    return dmg;
  }

  function hasUnspentEnemyBurst(enemies) {
    return enemies.some((e) => {
      if (!e.alive || e.ap <= 0 || e.confused) return false;
      if (e.templateKey === 'swordsman' && !(e.usedSkillsThisRound.heavy_strike >= 1)) return true;
      if (e.templateKey === 'knight' && !(e.usedSkillsThisRound.pursuit >= 1)) return true;
      if (e.templateKey === 'ogre' && !(e.usedSkillsThisRound.ogre_smash >= 1)) return true;
      if (e.templateKey === 'wolf' && !(e.usedSkillsThisRound.bloodthirst >= 1)) return true;
      return false;
    });
  }

  function generateEasyAiPlans(aiActors, enemies) {
    const b = state.battle;
    aiActors.forEach((u) => {
      if (u.confused) {
        b.plans.red[u.id] = { unitId: u.id, skillId: 'confused_attack', targets: [] };
        return;
      }
      const basic = getSkillDef(u, 'basic_attack');
      const legalEnemies = getLegalTargetsForSkill(u, basic, []).map(getUnitById).filter(Boolean);
      if (legalEnemies.length === 0) return;

      const usableSkills = UNIT_TEMPLATES[u.templateKey].skills.filter(
        (s) => s.isSkill && canUseSkill(u, s)
      );

      // 轻松难度：约 60% 概率只用普攻且目标随机；40% 概率随机丢一个可用技能
      if (usableSkills.length === 0 || battleRand() < 0.6) {
        const randEnemy = legalEnemies[Math.floor(battleRand() * legalEnemies.length)];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [randEnemy.id] };
        return;
      }

      const sk = usableSkills[Math.floor(battleRand() * usableSkills.length)];
      if (sk.targetType === 'self') {
        b.plans.red[u.id] = { unitId: u.id, skillId: sk.id, targets: [u.id] };
      } else if (sk.targetType === 'ally_single') {
        const allies = getAliveFieldUnits('red');
        const pick = allies[Math.floor(battleRand() * allies.length)] || u;
        b.plans.red[u.id] = { unitId: u.id, skillId: sk.id, targets: [pick.id] };
      } else if (sk.targetType === 'enemy_multi_2') {
        const picked = [];
        const taunter = getActiveTaunter(u);
        if (taunter) picked.push(taunter.id);
        const pool = [...enemies].sort(() => battleRand() - 0.5);
        for (const e of pool) {
          if (picked.length >= Math.min(2, enemies.length)) break;
          if (!picked.includes(e.id)) picked.push(e.id);
        }
        b.plans.red[u.id] = { unitId: u.id, skillId: sk.id, targets: picked };
      } else {
        const randEnemy = legalEnemies[Math.floor(battleRand() * legalEnemies.length)];
        b.plans.red[u.id] = { unitId: u.id, skillId: sk.id, targets: [randEnemy.id] };
      }
    });
  }

  function generateTacticalAiPlans(aiActors, enemies, isMaster) {
    const b = state.battle;
    const alliesField = getAliveFieldUnits('red');
    const blueAllAlive = getAliveUnits('blue');
    const blueHasBurst = hasUnspentEnemyBurst(enemies);
    const blueAggroRate =
      b.aiMemory && b.aiMemory.bluePhase1Checks > 0
        ? b.aiMemory.bluePhase1Bursts / b.aiMemory.bluePhase1Checks
        : 0.6;

    // 同阵营协同共享账本（规则允许同阵营彼此知晓）
    const plannedDmg = {};
    const plannedBlockBroken = new Set();
    const plannedCursed = new Set();
    const plannedConfused = new Set();
    const plannedShielded = new Set();
    const plannedAggressionHit = new Set();
    let teamPlannedTaunt = false;

    const getRemEffHp = (e) => Math.max(0, e.hp + e.shield - (plannedDmg[e.id] || 0));
    const addPlannedDmg = (e, dmg) => {
      plannedDmg[e.id] = (plannedDmg[e.id] || 0) + dmg;
    };

    const scoreTarget = (e, attacker, isHeavyNuke = false, attackDodge = 1) => {
      const remHp = getRemEffHp(e);
      if (remHp <= 0) return -500; // 队友已足够斩杀，避免溢出浪费

      let sc = 40 - remHp * 0.9;
      if (remHp <= 10) sc += 22;

      // 哥布林魔法标记目标：杀掉下回合免费多一只哥布林
      if (e.goblinMarkList && e.goblinMarkList.some((m) => m.shamanSide === 'red')) {
        sc += 36;
      }

      // 已被诅咒或本轮将挂诅咒：多段打击赚满 -4 上限
      if (e.curses.length > 0 || plannedCursed.has(e.id)) {
        sc += 24;
      }

      // 威胁值加权
      sc += e.atk * Math.max(1, e.ap) * 1.5;

      // 防御态规避/破防逻辑
      const blockUp = e.blockActive && !plannedBlockBroken.has(e.id);
      if (blockUp) {
        sc += isHeavyNuke ? -90 : 8; // 重击严禁撞格挡；低伤单位可帮队友破格挡
      }
      if (getEffectiveDodge(e) >= 2) {
        sc += attackDodge >= 2 ? 42 : -120; // 暗杀专破躲闪，普攻/重击绝不撞躲闪
      }

      // 大师级专属策略（完全基于公开信息）
      if (isMaster) {
        // 1) 反制小闪电：敌方魔法学徒正在引导劈红方的小闪电 -> 集火秒学徒诱发蓝方反噬！
        const hasLiveLightning = b.pendingLightnings.some(
          (l) => l.casterId === e.id && l.triggerRound === b.round + 1
        );
        if (hasLiveLightning) sc += 95;

        // 2) 反制骑士「孤勇」：敌方仅剩骑士 + 1 队友时，绝不先杀队友养大骑士，优先集火骑士！
        const blueHasKnight = blueAllAlive.some((u) => u.templateKey === 'knight');
        if (blueHasKnight && blueAllAlive.length === 2) {
          if (e.templateKey === 'knight') sc += 75;
          else sc -= 55;
        }
      }

      return sc;
    };

    // 规划优先级：盾卫/萨满/哥布林（控场与破防）→ 座狼/魔法学徒 → 剑士/骑士/食人魔（大招收割）
    const roleOrder = {
      shieldbearer: 1,
      goblin_shaman: 2,
      goblin: 3,
      wolf: 4,
      mage_apprentice: 5,
      swordsman: 6,
      knight: 7,
      ogre: 8
    };
    const sortedActors = [...aiActors].sort(
      (a, c) => (roleOrder[a.templateKey] || 9) - (roleOrder[c.templateKey] || 9)
    );

    sortedActors.forEach((u) => {
      if (u.confused) {
        b.plans.red[u.id] = { unitId: u.id, skillId: 'confused_attack', targets: [] };
        return;
      }

      const basic = getSkillDef(u, 'basic_attack');
      const legalEnemies = getLegalTargetsForSkill(u, basic, []).map(getUnitById).filter(Boolean);
      if (legalEnemies.length === 0) return;

      // 1) 盾卫：优先先制嘲讽吸收敌方未交爆发，或精准守卫最易被集火的残血核心
      if (u.templateKey === 'shieldbearer') {
        const taunt = getSkillDef(u, 'taunt');
        const guard = getSkillDef(u, 'guard');

        // 若敌方仍有高爆发未交且本轮还没人嘲讽，先制嘲讽锁死两大威胁（同时可破剑士格挡！）
        if (canUseSkill(u, taunt) && !teamPlannedTaunt && (blueHasBurst || (b.phase === 1 && enemies.length >= 2))) {
          const picked = [];
          const taunter = getActiveTaunter(u);
          if (taunter) picked.push(taunter.id);
          const threatSorted = [...enemies].sort((a, c) => {
            const sA =
              (a.confused ? -40 : 0) +
              a.atk * Math.max(1, a.ap) * 2 +
              (a.templateKey === 'knight' || a.templateKey === 'ogre' || a.templateKey === 'swordsman' ? 14 : 0) +
              (a.blockActive ? 10 : 0);
            const sC =
              (c.confused ? -40 : 0) +
              c.atk * Math.max(1, c.ap) * 2 +
              (c.templateKey === 'knight' || c.templateKey === 'ogre' || c.templateKey === 'swordsman' ? 14 : 0) +
              (c.blockActive ? 10 : 0);
            return sC - sA;
          });
          for (const e of threatSorted) {
            if (picked.length >= Math.min(2, enemies.length)) break;
            if (!picked.includes(e.id)) picked.push(e.id);
          }
          teamPlannedTaunt = true;
          picked.forEach((eid) => {
            const e = getUnitById(eid);
            if (!e) return;
            if (e.blockActive) plannedBlockBroken.add(e.id);
            addPlannedDmg(e, aiEstimateDamage(u, e, 0.5, 1, plannedBlockBroken.has(e.id)));
          });
          b.plans.red[u.id] = { unitId: u.id, skillId: 'taunt', targets: picked };
          return;
        }

        if (canUseSkill(u, guard)) {
          const hitsMap = (b.aiMemory && b.aiMemory.blueTargetHits) || {};
          const needGuard = [...alliesField]
            .filter((a) => !plannedShielded.has(a.id))
            .sort((a, c) => {
              const riskA =
                (1 - a.hp / a.maxHp) * 50 +
                (a.hp + a.shield <= 14 ? 25 : 0) +
                (isMaster ? (hitsMap[a.id] || 0) * 8 : 0) +
                (a.templateKey === 'mage_apprentice' || a.templateKey === 'goblin_shaman' ? 12 : 0);
              const riskC =
                (1 - c.hp / c.maxHp) * 50 +
                (c.hp + c.shield <= 14 ? 25 : 0) +
                (isMaster ? (hitsMap[c.id] || 0) * 8 : 0) +
                (c.templateKey === 'mage_apprentice' || c.templateKey === 'goblin_shaman' ? 12 : 0);
              return riskC - riskA;
            })[0];
          if (needGuard && (needGuard.hp / needGuard.maxHp < 0.85 || blueHasBurst)) {
            plannedShielded.add(needGuard.id);
            b.plans.red[u.id] = { unitId: u.id, skillId: 'guard', targets: [needGuard.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        if (t.blockActive) plannedBlockBroken.add(t.id);
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 2) 哥布林萨满：混乱点名高攻核 / 诅咒贴给己方集火目标打满 -4 上限
      if (u.templateKey === 'goblin_shaman') {
        const chaos = getSkillDef(u, 'chaos_magic');
        const curse = getSkillDef(u, 'curse_magic');

        if (canUseSkill(u, chaos)) {
          const chaosTarget = [...legalEnemies]
            .filter((e) => !e.confused && !plannedConfused.has(e.id) && getEffectiveDodge(e) <= 1 && getRemEffHp(e) > 0)
            .sort((a, c) => {
              const sA = a.atk * Math.max(1, a.ap) * 3 + (a.templateKey === 'ogre' || a.templateKey === 'knight' ? 18 : 0);
              const sC = c.atk * Math.max(1, c.ap) * 3 + (c.templateKey === 'ogre' || c.templateKey === 'knight' ? 18 : 0);
              return sC - sA;
            })[0];
          if (chaosTarget && (chaosTarget.atk >= 4 || b.phase === 1 || isMaster)) {
            plannedConfused.add(chaosTarget.id);
            if (chaosTarget.blockActive) plannedBlockBroken.add(chaosTarget.id);
            addPlannedDmg(chaosTarget, aiEstimateDamage(u, chaosTarget, 1.0, 1));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'chaos_magic', targets: [chaosTarget.id] };
            return;
          }
        }

        if (canUseSkill(u, curse)) {
          const curseTarget = [...legalEnemies]
            .filter((e) => getEffectiveDodge(e) <= 1 && getRemEffHp(e) > 4)
            .sort((a, c) => scoreTarget(c, u, false) + c.maxHp * 0.4 - (scoreTarget(a, u, false) + a.maxHp * 0.4))[0];
          if (curseTarget) {
            plannedCursed.add(curseTarget.id);
            if (curseTarget.blockActive) plannedBlockBroken.add(curseTarget.id);
            addPlannedDmg(curseTarget, aiEstimateDamage(u, curseTarget, 2.0, 1));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'curse_magic', targets: [curseTarget.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        if (t.blockActive) plannedBlockBroken.add(t.id);
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 3) 哥布林：精准躲闪大招 / 暗杀破闪与收割 / 普攻破格挡与分散叠侵略
      if (u.templateKey === 'goblin') {
        const evade = getSkillDef(u, 'evade');
        const assassinate = getSkillDef(u, 'assassinate');

        // 仅在对手仍有未交爆发且自己未受保护/血量危险时精准躲闪
        const shouldEvade =
          canUseSkill(u, evade) &&
          !u.mountedOnId &&
          u.tempDodge < 2 &&
          !teamPlannedTaunt &&
          blueHasBurst &&
          (u.hp <= 12 || (isMaster && b.phase === 1 && blueAggroRate >= 0.5 && battleRand() < 0.6));
        if (shouldEvade) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'evade', targets: [u.id] };
          return;
        }

        // 优先用廉价普攻帮队友打掉蓝方格挡（不浪费暗杀）
        const blockingEnemy = legalEnemies.find((e) => e.blockActive && !plannedBlockBroken.has(e.id));
        if (blockingEnemy && aiActors.length >= 2) {
          plannedBlockBroken.add(blockingEnemy.id);
          addPlannedDmg(blockingEnemy, aiEstimateDamage(u, blockingEnemy, 1.0, 1));
          b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [blockingEnemy.id] };
          return;
        }

        if (canUseSkill(u, assassinate)) {
          // 优先用暗杀(躲闪值2)打躲闪态敌人或高优先级集火目标
          const t = [...legalEnemies].sort(
            (a, c) => scoreTarget(c, u, false, 2) - scoreTarget(a, u, false, 2)
          )[0];
          const dmg = aiEstimateDamage(u, t, 2.0, 2, plannedBlockBroken.has(t.id));
          addPlannedDmg(t, dmg);
          if (dmg > t.shield) plannedAggressionHit.add(`${u.id}::${t.id}`);
          b.plans.red[u.id] = { unitId: u.id, skillId: 'assassinate', targets: [t.id] };
          return;
        }

        // 普攻：优先打本回合尚未触发侵略且无护盾的目标，同时兼顾集火
        const t = [...legalEnemies].sort((a, c) => {
          const aggA = a.shield === 0 && !plannedAggressionHit.has(`${u.id}::${a.id}`) ? 16 : 0;
          const aggC = c.shield === 0 && !plannedAggressionHit.has(`${u.id}::${c.id}`) ? 16 : 0;
          return scoreTarget(c, u, false) + aggC - (scoreTarget(a, u, false) + aggA);
        })[0];
        const dmg = aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id));
        addPlannedDmg(t, dmg);
        if (dmg > t.shield) plannedAggressionHit.add(`${u.id}::${t.id}`);
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 4) 座狼：精准找残血吃 250% 嗜血 / 第 2 轮为抢先手开冲锋
      if (u.templateKey === 'wolf') {
        const blood = getSkillDef(u, 'bloodthirst');
        const charge = getSkillDef(u, 'charge');

        if (canUseSkill(u, blood)) {
          const bestBlood = [...legalEnemies]
            .filter((e) => getEffectiveDodge(e) <= 1 && getRemEffHp(e) > 0)
            .sort((a, c) => {
              const injA = a.hp < a.maxHp || (plannedDmg[a.id] || 0) > a.shield ? 26 : 0;
              const injC = c.hp < c.maxHp || (plannedDmg[c.id] || 0) > c.shield ? 26 : 0;
              return scoreTarget(c, u, true) + injC - (scoreTarget(a, u, true) + injA);
            })[0];
          if (bestBlood && (bestBlood.hp < bestBlood.maxHp || u.ap === 1 || isMaster)) {
            const mult = bestBlood.hp < bestBlood.maxHp ? 2.5 : 1.5;
            addPlannedDmg(bestBlood, aiEstimateDamage(u, bestBlood, mult, 1, plannedBlockBroken.has(bestBlood.id)));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'bloodthirst', targets: [bestBlood.id] };
            return;
          }
        }

        // 若敌方有骑士(速7)或高速单位，且当前已无嗜血，开冲锋下回合 9 速先手压制
        const enemyFasterOrEqual = enemies.some((e) => getEffectiveSpd(e) >= getEffectiveSpd(u));
        if (canUseSkill(u, charge) && !u.chargeNextRound && enemyFasterOrEqual && b.phase >= 2) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'charge', targets: [u.id] };
          return;
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id)));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 5) 魔法学徒：防反噬精准挂小闪电（专劈血厚核心）/ 魔法球精准减速高速核
      if (u.templateKey === 'mage_apprentice') {
        const lightning = getSkillDef(u, 'mini_lightning');
        const ball = getSkillDef(u, 'magic_ball');

        if (canUseSkill(u, lightning) && u.hp >= 11) {
          // 只劈本回合极不可能被己方打死的高血量高威胁目标，杜绝反噬
          const safeHighValue = [...legalEnemies]
            .filter((e) => getRemEffHp(e) >= 14 && getEffectiveDodge(e) <= 1)
            .sort((a, c) => c.atk * c.maxAp + c.hp * 0.5 - (a.atk * a.maxAp + a.hp * 0.5))[0];
          if (safeHighValue) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'mini_lightning', targets: [safeHighValue.id] };
            return;
          }
        }

        if (canUseSkill(u, ball)) {
          const t = [...legalEnemies]
            .filter((e) => getEffectiveDodge(e) <= 1 && getRemEffHp(e) > 0)
            .sort((a, c) => scoreTarget(c, u, true) + getEffectiveSpd(c) * 4 - (scoreTarget(a, u, true) + getEffectiveSpd(a) * 4))[0];
          if (t) {
            addPlannedDmg(t, aiEstimateDamage(u, t, 2.0, 1, plannedBlockBroken.has(t.id)));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'magic_ball', targets: [t.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id)));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 6) 剑士：精准算斩杀 / 只在对手真有未交大招时读牌格挡 / 绝不拿重击撞格挡或躲闪
      if (u.templateKey === 'swordsman') {
        const heavy = getSkillDef(u, 'heavy_strike');
        const block = getSkillDef(u, 'block');

        // 优先斩杀（含队友已铺垫的伤害）
        if (canUseSkill(u, heavy)) {
          const lethal = [...legalEnemies]
            .filter((e) => getRemEffHp(e) > 0)
            .find((e) => {
              const dmg = aiEstimateDamage(u, e, 3.0, 1, plannedBlockBroken.has(e.id));
              return dmg >= getRemEffHp(e) && getRemEffHp(e) > u.atk;
            });
          if (lethal) {
            addPlannedDmg(lethal, aiEstimateDamage(u, lethal, 3.0, 1, plannedBlockBroken.has(lethal.id)));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [lethal.id] };
            return;
          }
        }

        // 大师/困难：追踪对手未交爆发才开格挡（对方技能交完绝不空格挡！）
        const blockChance = isMaster ? (blueAggroRate >= 0.5 ? 0.55 : 0.35) : 0.35;
        if (
          canUseSkill(u, block) &&
          !u.blockActive &&
          !teamPlannedTaunt &&
          blueHasBurst &&
          (u.hp <= 15 || (b.phase === 1 && battleRand() < blockChance))
        ) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'block', targets: [u.id] };
          return;
        }

        if (canUseSkill(u, heavy)) {
          const bestHeavy = [...legalEnemies]
            .filter((e) => getRemEffHp(e) > 0 && getEffectiveDodge(e) <= 1 && (!e.blockActive || plannedBlockBroken.has(e.id)))
            .sort((a, c) => scoreTarget(c, u, true) - scoreTarget(a, u, true))[0];
          if (bestHeavy) {
            addPlannedDmg(bestHeavy, aiEstimateDamage(u, bestHeavy, 3.0, 1, plannedBlockBroken.has(bestHeavy.id)));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [bestHeavy.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        if (t.blockActive) plannedBlockBroken.add(t.id);
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id)));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 7) 骑士：精算「追击」连斩线，无法立刻连斩且有剩余攻速时先开「逐风」
      if (u.templateKey === 'knight') {
        const wind = getSkillDef(u, 'wind_chaser');
        const pursuit = getSkillDef(u, 'pursuit');
        const slowerEnemies = legalEnemies.filter((e) => getEffectiveSpd(e) < getEffectiveSpd(u));

        // 若此刻直接用追击就能斩杀一个高价值目标并触发 2 段连斩，立刻斩杀！
        if (canUseSkill(u, pursuit)) {
          const instantKill = [...legalEnemies]
            .filter((e) => getRemEffHp(e) > 0 && getEffectiveDodge(e) <= 1 && (!e.blockActive || plannedBlockBroken.has(e.id)))
            .sort((a, c) => scoreTarget(c, u, true) - scoreTarget(a, u, true))
            .find((e) => aiEstimateDamage(u, e, 3.0, 1, plannedBlockBroken.has(e.id)) >= getRemEffHp(e));
          if (instantKill && (u.windChaserThisRound || enemies.length >= 2)) {
            addPlannedDmg(instantKill, aiEstimateDamage(u, instantKill, 3.0, 1, plannedBlockBroken.has(instantKill.id)));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'pursuit', targets: [instantKill.id] };
            return;
          }
        }

        if (canUseSkill(u, wind) && !u.windChaserThisRound && u.ap >= 2 && slowerEnemies.length > 0) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'wind_chaser', targets: [u.id] };
          return;
        }

        if (canUseSkill(u, pursuit)) {
          const bestTarget = [...legalEnemies]
            .filter((e) => getRemEffHp(e) > 0 && getEffectiveDodge(e) <= 1 && (!e.blockActive || plannedBlockBroken.has(e.id)))
            .sort((a, c) => scoreTarget(c, u, true) - scoreTarget(a, u, true))[0];
          if (bestTarget) {
            addPlannedDmg(bestTarget, aiEstimateDamage(u, bestTarget, 3.0, 1, plannedBlockBroken.has(bestTarget.id)));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'pursuit', targets: [bestTarget.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id)));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 8) 食人魔：重击绝不撞躲闪/格挡，精准斩杀或打残高威胁目标（配合回合末吞食！）
      if (u.templateKey === 'ogre') {
        const smash = getSkillDef(u, 'ogre_smash');
        if (canUseSkill(u, smash)) {
          const bestSmash = [...legalEnemies]
            .filter((e) => getRemEffHp(e) > 0 && getEffectiveDodge(e) <= 1 && (!e.blockActive || plannedBlockBroken.has(e.id)))
            .sort((a, c) => {
              const dmgA = aiEstimateDamage(u, a, 3.0, 1, plannedBlockBroken.has(a.id));
              const dmgC = aiEstimateDamage(u, c, 3.0, 1, plannedBlockBroken.has(c.id));
              const killBonusA = dmgA >= getRemEffHp(a) && getRemEffHp(a) > u.atk ? 35 : 0;
              const killBonusC = dmgC >= getRemEffHp(c) && getRemEffHp(c) > u.atk ? 35 : 0;
              return scoreTarget(c, u, true) + killBonusC - (scoreTarget(a, u, true) + killBonusA);
            })[0];
          if (bestSmash) {
            addPlannedDmg(bestSmash, aiEstimateDamage(u, bestSmash, 3.0, 1, plannedBlockBroken.has(bestSmash.id)));
            b.plans.red[u.id] = { unitId: u.id, skillId: 'ogre_smash', targets: [bestSmash.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id)));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
      }
    });
  }

  function generateAiPlans() {
    const b = state.battle;
    const aiActors = getRequiredPlanActors('red');
    const enemies = getAliveFieldUnits('blue');
    if (enemies.length === 0) return;

    const diff = getActiveAiDifficulty();
    if (diff === 'easy') {
      generateEasyAiPlans(aiActors, enemies);
      return;
    }
    if (diff === 'hard' || diff === 'master') {
      generateTacticalAiPlans(aiActors, enemies, diff === 'master');
      return;
    }

    // 默认「标准 (normal)」战术 AI
    const shieldedThisPhase = new Set();

    aiActors.forEach((u) => {
      if (u.confused) {
        b.plans.red[u.id] = { unitId: u.id, skillId: 'confused_attack', targets: [] };
        return;
      }

      const basic = getSkillDef(u, 'basic_attack');
      const legalEnemies = getLegalTargetsForSkill(u, basic, []).map(getUnitById).filter(Boolean);
      if (legalEnemies.length === 0) return;

      if (u.templateKey === 'swordsman') {
        const heavy = getSkillDef(u, 'heavy_strike');
        const block = getSkillDef(u, 'block');
        if (canUseSkill(u, heavy)) {
          const lethal = legalEnemies.find((e) => {
            const raw = calcScaledDamage(u.atk, 3.0);
            const eff = e.templateKey === 'shieldbearer' ? Math.max(0, raw - 1) : raw;
            return !e.blockActive && getEffectiveDodge(e) <= 1 && eff >= e.hp + e.shield;
          });
          if (lethal) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [lethal.id] };
            return;
          }
        }
        const threat = enemies.some(
          (e) => (e.templateKey === 'swordsman' || e.templateKey === 'ogre' || e.templateKey === 'knight') && e.ap > 0
        );
        if (canUseSkill(u, block) && !u.blockActive && threat && battleRand() < 0.36) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'block', targets: [u.id] };
          return;
        }
        if (canUseSkill(u, heavy) && battleRand() < 0.72) {
          const t = [...legalEnemies].sort((a, c) => (a.blockActive ? 50 : 0) + a.hp - ((c.blockActive ? 50 : 0) + c.hp))[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [t.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'shieldbearer') {
        const guard = getSkillDef(u, 'guard');
        const taunt = getSkillDef(u, 'taunt');
        const allies = getAliveFieldUnits('red');
        if (canUseSkill(u, guard)) {
          const endangered = [...allies]
            .filter((a) => !shieldedThisPhase.has(a.id))
            .sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
          if (endangered && (endangered.hp / endangered.maxHp < 0.75 || battleRand() < 0.48)) {
            shieldedThisPhase.add(endangered.id);
            b.plans.red[u.id] = { unitId: u.id, skillId: 'guard', targets: [endangered.id] };
            return;
          }
        }
        if (canUseSkill(u, taunt) && (enemies.length >= 2 || battleRand() < 0.55)) {
          const picked = [];
          const taunter = getActiveTaunter(u);
          if (taunter) picked.push(taunter.id);
          const sorted = [...enemies].sort((a, c) => c.atk * c.ap - a.atk * a.ap);
          for (const e of sorted) {
            if (picked.length >= Math.min(2, enemies.length)) break;
            if (!picked.includes(e.id)) picked.push(e.id);
          }
          b.plans.red[u.id] = { unitId: u.id, skillId: 'taunt', targets: picked };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp - c.hp)[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'mage_apprentice') {
        const lightning = getSkillDef(u, 'mini_lightning');
        const ball = getSkillDef(u, 'magic_ball');
        if (canUseSkill(u, lightning) && u.hp >= 10) {
          const durable = [...legalEnemies].sort((a, c) => (c.hp + c.shield) - (a.hp + a.shield))[0];
          if (durable && durable.hp + durable.shield >= 12 && battleRand() < 0.65) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'mini_lightning', targets: [durable.id] };
            return;
          }
        }
        if (canUseSkill(u, ball) && battleRand() < 0.72) {
          const fast = [...legalEnemies].sort((a, c) => getEffectiveSpd(c) - getEffectiveSpd(a))[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'magic_ball', targets: [fast.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'knight') {
        const wind = getSkillDef(u, 'wind_chaser');
        const pursuit = getSkillDef(u, 'pursuit');
        const slowerEnemies = legalEnemies.filter((e) => getEffectiveSpd(e) < getEffectiveSpd(u));
        // 若还能在后续轮次输出且存在更慢敌人，先手开逐风放大追击伤害
        if (canUseSkill(u, wind) && !u.windChaserThisRound && u.ap >= 2 && slowerEnemies.length > 0) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'wind_chaser', targets: [u.id] };
          return;
        }
        if (canUseSkill(u, pursuit)) {
          // 优先挑能被追击一刀斩杀的目标触发连斩
          const killable = legalEnemies.find((e) => {
            const base = u.atk + (u.windChaserThisRound && getEffectiveSpd(e) < getEffectiveSpd(u) ? 2 : 0);
            return !e.blockActive && getEffectiveDodge(e) <= 1 && base * 3 >= e.hp + e.shield;
          });
          const t = killable || [...legalEnemies].sort((a, c) => (a.hp + a.shield) - (c.hp + c.shield))[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'pursuit', targets: [t.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => (a.hp + a.shield) - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'goblin') {
        const evade = getSkillDef(u, 'evade');
        const assassinate = getSkillDef(u, 'assassinate');
        if (canUseSkill(u, evade) && !u.mountedOnId && u.tempDodge < 2 && u.hp <= 11 && battleRand() < 0.45) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'evade', targets: [u.id] };
          return;
        }
        if (canUseSkill(u, assassinate)) {
          const target = [...legalEnemies].sort((a, c) => {
            const sA = (getEffectiveDodge(a) >= 2 ? -30 : 0) + a.shield * 3 + a.hp;
            const sC = (getEffectiveDodge(c) >= 2 ? -30 : 0) + c.shield * 3 + c.hp;
            return sA - sC;
          })[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'assassinate', targets: [target.id] };
          return;
        }
        const target = [...legalEnemies].sort((a, c) => a.shield * 5 + a.hp - (c.shield * 5 + c.hp))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [target.id] };
        return;
      }

      if (u.templateKey === 'goblin_shaman') {
        const curse = getSkillDef(u, 'curse_magic');
        const chaos = getSkillDef(u, 'chaos_magic');
        // 优先用混乱魔法干扰敌方高攻核心（骑士/剑士/食人魔）
        if (canUseSkill(u, chaos) && battleRand() < 0.62) {
          const highThreat = [...legalEnemies]
            .filter((e) => !e.confused)
            .sort((a, c) => c.atk * Math.max(1, c.ap) - a.atk * Math.max(1, a.ap))[0];
          if (highThreat) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'chaos_magic', targets: [highThreat.id] };
            return;
          }
        }
        // 诅咒魔法打高血量前排或集火目标
        if (canUseSkill(u, curse)) {
          const tanky = [...legalEnemies].sort((a, c) => c.maxHp - a.maxHp)[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'curse_magic', targets: [tanky.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'wolf') {
        const blood = getSkillDef(u, 'bloodthirst');
        const charge = getSkillDef(u, 'charge');
        if (canUseSkill(u, blood)) {
          const injured = legalEnemies.find((e) => e.hp < e.maxHp);
          if (injured || battleRand() < 0.65) {
            const t = injured || legalEnemies[0];
            b.plans.red[u.id] = { unitId: u.id, skillId: 'bloodthirst', targets: [t.id] };
            return;
          }
        }
        if (canUseSkill(u, charge) && !u.chargeNextRound && b.phase === 2 && battleRand() < 0.45) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'charge', targets: [u.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'ogre') {
        const smash = getSkillDef(u, 'ogre_smash');
        if (canUseSkill(u, smash)) {
          const t = [...legalEnemies].sort((a, c) => {
            const penaltyA = (a.blockActive ? 40 : 0) + (getEffectiveDodge(a) >= 2 ? 60 : 0);
            const penaltyC = (c.blockActive ? 40 : 0) + (getEffectiveDodge(c) >= 2 ? 60 : 0);
            return penaltyA + a.hp - (penaltyC + c.hp);
          })[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'ogre_smash', targets: [t.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
      }
    });
  }

  // =========================================================
  // 9. 开牌与按先制/移速逐条结算引擎
  // =========================================================
  function setRevealDirection(actorSide, targetKind) {
    const el = $('revealDirection');
    if (targetKind === 'friendly_fire') {
      el.className = 'reveal-direction neutral';
      el.textContent = '🌀 混乱失控 · 攻击友军';
    } else if (targetKind === 'self' || targetKind === 'ally') {
      el.className = `reveal-direction ${actorSide === 'red' ? 'red-to-blue' : ''}`;
      el.textContent = actorSide === 'blue' ? '🔵 蓝方自身/友军增益' : '🔴 红方自身/友军增益';
    } else if (actorSide === 'blue') {
      el.className = 'reveal-direction';
      el.textContent = '🔵 蓝方 ───▶ 🔴 红方';
    } else if (actorSide === 'red') {
      el.className = 'reveal-direction red-to-blue';
      el.textContent = '🔵 蓝方 ◀─── 🔴 红方';
    } else {
      el.className = 'reveal-direction neutral';
      el.textContent = '⚡ 回合初全域结算';
    }
  }

  async function resolvePhase(token) {
    if (!isBattleValid(token)) return;
    const b = state.battle;
    b.stage = 'resolving';
    b.selectedCardId = null;
    b.selectedActorId = null;
    b.pendingSkillId = null;
    b.pendingTargets = [];

    ['blue', 'red'].forEach((side) => {
      Object.entries(b.plans[side]).forEach(([uid, plan]) => {
        if (plan.skillId !== 'confused_attack') {
          b.lastPhasePlans[side][uid] = {
            unitId: plan.unitId,
            skillId: plan.skillId,
            targets: [...plan.targets]
          };
        }
      });
    });

    // 合法记录已开牌的蓝方历史习惯（仅供大师 AI 后续轮次读牌使用，开牌后才可见）
    if (state.mode === 'pve' && b.aiMemory) {
      const burstIds = ['heavy_strike', 'pursuit', 'ogre_smash', 'assassinate', 'bloodthirst'];
      if (b.phase === 1) b.aiMemory.bluePhase1Checks += 1;
      let usedBurstThisPhase = false;
      Object.values(b.plans.blue).forEach((plan) => {
        if (burstIds.includes(plan.skillId)) usedBurstThisPhase = true;
        plan.targets.forEach((tid) => {
          const tu = getUnitById(tid);
          if (tu && tu.side === 'red') {
            b.aiMemory.blueTargetHits[tid] = (b.aiMemory.blueTargetHits[tid] || 0) + 1;
          }
        });
      });
      if (b.phase === 1 && usedBurstThisPhase) b.aiMemory.bluePhase1Bursts += 1;
    }

    const activeCardIds = new Set();
    ['blue', 'red'].forEach((side) => {
      Object.values(b.plans[side]).forEach((plan) => {
        const u = getUnitById(plan.unitId);
        if (!u) return;
        activeCardIds.add(u.mountedOnId ? u.mountedOnId : u.id);
      });
    });

    function isTauntPriorityCard(cardUnit) {
      const plan = b.plans[cardUnit.side][cardUnit.id];
      return Boolean(plan && plan.skillId === 'taunt' && !cardUnit.confused);
    }

    const orderedCards = getSortedTurnOrder(
      Array.from(activeCardIds).map(getUnitById).filter(Boolean)
    ).sort((a, c) => (isTauntPriorityCard(c) ? 1 : 0) - (isTauntPriorityCard(a) ? 1 : 0));

    renderBattle();
    $('revealCallout').classList.remove('hidden');
    $('bannerText').textContent = '双方指令已同步揭晓！正在按先制与移速顺序逐条结算……';

    const revealSummary = orderedCards
      .map((u) => {
        const parts = [];
        const p1 = b.plans[u.side][u.id];
        if (p1) parts.push(getSkillDef(u, p1.skillId).name);
        if (u.riderId) {
          const r = getUnitById(u.riderId);
          const p2 = r && b.plans[u.side][r.id];
          if (p2) parts.push(`骑手:${getSkillDef(r, p2.skillId).name}`);
        }
        const spdTag = isTauntPriorityCard(u) ? '嘲讽先制' : `速${getEffectiveSpd(u)}`;
        return `${u.name}(${spdTag})→${parts.join('+')}`;
      })
      .join(' ｜ ');
    addLog(`🃏 本轮开牌序：${revealSummary}`, 'system');
    await sleep(getAnimDelay(460));
    if (!isBattleValid(token)) return;

    const mountOrder = getActiveSettings().mountOrder;

    for (let i = 0; i < orderedCards.length; i++) {
      if (!isBattleValid(token)) return;
      const cardUnit = orderedCards[i];
      const rider = cardUnit.riderId ? getUnitById(cardUnit.riderId) : null;

      const subActors = [];
      if (rider && b.plans[cardUnit.side][rider.id]) {
        if (mountOrder === 'goblin_first') {
          subActors.push(rider);
          if (b.plans[cardUnit.side][cardUnit.id]) subActors.push(cardUnit);
        } else {
          if (b.plans[cardUnit.side][cardUnit.id]) subActors.push(cardUnit);
          subActors.push(rider);
        }
      } else if (b.plans[cardUnit.side][cardUnit.id]) {
        subActors.push(cardUnit);
      }

      for (const actor of subActors) {
        if (!isBattleValid(token)) return;
        const plan = b.plans[actor.side][actor.id];
        if (!plan) continue;
        const skill = getSkillDef(actor, plan.skillId);

        b.actingUnitId = actor.mountedOnId ? actor.mountedOnId : actor.id;
        b.actingTargetIds = [];
        b.actingTargetKind = null;

        const isTauntAct = skill.id === 'taunt' && !actor.confused;
        $('revealStepTag').textContent = isTauntAct
          ? `结算 ${i + 1} / ${orderedCards.length} · ⚡ 嘲讽先制`
          : `结算 ${i + 1} / ${orderedCards.length} · 移速 ${getEffectiveSpd(cardUnit)}`;
        $('revealActor').textContent = `${actor.avatar} ${actor.name}${actor.mountedOnId ? ' (骑乘)' : ''}`;

        if (!actor.alive) {
          setRevealDirection(actor.side, 'self');
          $('revealDesc').textContent = `已被先手击杀，原定「${skill.name}」中断作废！`;
          addLog(`☠️ ${actor.name} 已被先手击杀，原定指令「${skill.name}」无法执行！`, 'kill');
          renderBattle();
          await waitResolutionStep(650, token);
          continue;
        }

        // 哥布林萨满「混乱魔法」效果拦截（含本轮内被先手混乱的情况）
        if (actor.confused) {
          actor.confused = false;
          actor.ap = Math.max(0, actor.ap - 1);
          b.totalActionsResolved += 1;

          const allyPool = getAliveFieldUnits(actor.side);
          if (allyPool.length > 0) {
            const victim = allyPool[Math.floor(battleRand() * allyPool.length)];
            b.actingTargetIds = [victim.id];
            b.actingTargetKind = 'enemy';
            setRevealDirection(actor.side, 'friendly_fire');
            $('revealDesc').textContent = `处于「混乱」失控，被迫普攻己方 ${victim.shortName}！`;
            spawnFloatText(b.actingUnitId, '🌀 混乱失控!', 'magic');
            addLog(
              `🌀 ${actor.name} 受「混乱魔法」影响无法执行原定行动，失控普攻友军 ${victim.name}！`,
              'magic'
            );
            applyDamageHit(actor, victim, {
              name: '混乱普攻',
              id: 'confused_attack',
              attackDodge: 1,
              multiplier: 1.0,
              overrideAtk: null,
              isFriendlyFire: true
            });
          }

          renderBattle();
          const winnerAfterChaos = checkVictory();
          if (winnerAfterChaos) {
            finishBattle(winnerAfterChaos);
            return;
          }
          await waitResolutionStep(780, token);
          continue;
        }

        // 魔法学徒被动「不靠谱的魔法」判定（v0.2：1/3 省攻速、1/3 正常、1/3 失效但「不消耗攻速」仅消耗技能次数）
        let skipApCost = false;
        let skillFizzled = false;
        if (actor.templateKey === 'mage_apprentice' && skill.isSkill) {
          const roll = Math.floor(battleRand() * 3);
          if (roll === 0) {
            skipApCost = true;
            addLog(`✨ ${actor.name} 触发「不靠谱的魔法」→ 幸运节能！本次「${skill.name}」不消耗攻速！`, 'magic');
            spawnFloatText(b.actingUnitId, '✨ 0攻速施法', 'magic');
          } else if (roll === 2) {
            skillFizzled = true;
            skipApCost = true; // v0.2 核心变更：失效时消耗技能使用次数，但不消耗攻速！
            addLog(
              `💨 ${actor.name} 触发「不靠谱的魔法」→ 魔法哑火！「${skill.name}」失效并消耗本回合技能次数（不消耗攻速）！`,
              'magic'
            );
            setRevealDirection(actor.side, 'self');
            $('revealDesc').textContent = `「不靠谱的魔法」抽中哑火，「${skill.name}」失效（不耗攻速）！`;
            spawnFloatText(b.actingUnitId, '💨 哑火(省攻速)', 'miss');
          } else {
            addLog(`🎲 ${actor.name} 触发「不靠谱的魔法」→ 正常施法。`, actor.side);
          }
        }

        if (!skipApCost) {
          actor.ap = Math.max(0, actor.ap - skill.apCost);
        }
        actor.usedSkillsThisRound[skill.id] = (actor.usedSkillsThisRound[skill.id] || 0) + 1;
        b.totalActionsResolved += 1;

        if (!skillFizzled) {
          const redir = enforceTauntRedirect(actor, skill, plan.targets);
          if (redir.redirected) {
            const oldNames = plan.targets.map((id) => getUnitById(id)?.shortName || '?').join('、');
            plan.targets = redir.targets;
            const newNames = plan.targets.map((id) => getUnitById(id)?.shortName || '?').join('、');
            addLog(
              `💢 ${actor.name} 受【${redir.taunter.name}】嘲讽即刻生效影响，「${skill.name}」原定目标 ${oldNames} 已被强制改向为 ${newNames}！`,
              redir.taunter.side
            );
            spawnFloatText(b.actingUnitId, '💢 嘲讽改向!', 'dmg');
          }

          b.actingTargetKind =
            skill.targetType === 'self'
              ? 'self'
              : skill.targetType === 'ally_single'
                ? 'ally'
                : 'enemy';
          b.actingTargetIds = plan.targets.map((tid) => {
            const tu = getUnitById(tid);
            return tu && tu.mountedOnId ? tu.mountedOnId : tid;
          });
          setRevealDirection(actor.side, b.actingTargetKind);

          await executeSingleAction(actor, skill, plan.targets, token);
          if (!isBattleValid(token)) return;
        }

        renderBattle();
        const winner = checkVictory();
        if (winner) {
          finishBattle(winner);
          return;
        }
        await waitResolutionStep(780, token);
      }
    }

    if (!isBattleValid(token)) return;
    b.actingUnitId = null;
    b.actingTargetIds = [];
    b.actingTargetKind = null;
    $('revealCallout').classList.add('hidden');
    renderBattle();

    if (getRequiredPlanActors().length > 0) {
      b.phase += 1;
      await beginPhase(token, true);
    } else {
      await finishRoundAndStartNext(token);
    }
  }

  function enforceTauntRedirect(actor, skill, targetIds) {
    if (skill.targetType !== 'enemy_single' && skill.targetType !== 'enemy_multi_2') {
      return { targets: targetIds, redirected: false, taunter: null };
    }
    if (actor.mountedOnId) {
      return { targets: targetIds, redirected: false, taunter: null };
    }
    const taunter = getActiveTaunter(actor);
    if (!taunter) {
      return { targets: targetIds, redirected: false, taunter: null };
    }

    if (skill.targetType === 'enemy_single') {
      if (targetIds.length === 1 && targetIds[0] === taunter.id) {
        return { targets: targetIds, redirected: false, taunter };
      }
      return { targets: [taunter.id], redirected: true, taunter };
    }

    if (skill.targetType === 'enemy_multi_2') {
      if (targetIds.includes(taunter.id)) {
        return { targets: targetIds, redirected: false, taunter };
      }
      const enemySide = actor.side === 'blue' ? 'red' : 'blue';
      const aliveEnemies = getAliveFieldUnits(enemySide);
      if (aliveEnemies.length <= 1) {
        return { targets: [taunter.id], redirected: true, taunter };
      }
      const otherTarget = targetIds.find((id) => id !== taunter.id && getUnitById(id)?.alive);
      const newTargets = otherTarget ? [taunter.id, otherTarget] : [taunter.id];
      return { targets: newTargets, redirected: true, taunter };
    }

    return { targets: targetIds, redirected: false, taunter: null };
  }

  function computeKnightEffectiveBaseAtk(knight, target) {
    if (
      knight.templateKey === 'knight' &&
      knight.windChaserThisRound &&
      target &&
      target.side !== knight.side &&
      getEffectiveSpd(target) < getEffectiveSpd(knight)
    ) {
      return { atk: knight.atk + 2, windBonus: true };
    }
    return { atk: knight.atk, windBonus: false };
  }

  async function executeSingleAction(actor, skill, targetIds, token) {
    const logSide = actor.side;
    const visualId = actor.mountedOnId ? actor.mountedOnId : actor.id;

    if (skill.id === 'block') {
      actor.blockActive = true;
      const reduction = actor.atk * 3;
      $('revealDesc').textContent = `架起「格挡」（下一次敌方攻击减伤 ${fmtNum(reduction)}）`;
      addLog(
        `${actor.name} 使用「${skill.name}」，进入防御姿态！`,
        logSide,
        `下一次敌方单次攻击减伤 ${fmtNum(actor.atk)}×300% = ${fmtNum(reduction)}`
      );
      spawnFloatText(visualId, `格挡 -${fmtNum(reduction)}`, 'block');
      return;
    }

    if (skill.id === 'guard') {
      const target = getUnitById(targetIds[0]);
      if (!target || !target.alive) {
        $('revealDesc').textContent = '目标已阵亡，「守卫」落空。';
        addLog(`${actor.name} 使用「${skill.name}」，但目标已阵亡，技能落空。`, logSide);
        return;
      }
      const shieldGain = actor.atk * 2;
      target.shield += shieldGain;
      $('revealDesc').textContent = `为 ${target.shortName} 叠加 +${fmtNum(shieldGain)} 护盾`;
      addLog(
        `${actor.name} 使用「${skill.name}」，为 ${target.name} 添加护盾 +${fmtNum(shieldGain)}（当前护盾 ${fmtNum(target.shield)}）。`,
        logSide,
        `护盾 = 攻击 ${fmtNum(actor.atk)}×200% = ${fmtNum(shieldGain)}（可叠加、永久）`
      );
      spawnFloatText(target.id, `+${fmtNum(shieldGain)} 护盾`, 'shield');
      return;
    }

    if (skill.id === 'evade') {
      actor.tempDodge = 2;
      $('revealDesc').textContent = '进入「躲闪」态（下一次受击躲避值 = 2）';
      addLog(
        `${actor.name} 使用「${skill.name}」，下一次受到攻击时躲避值提升为 2！`,
        logSide,
        '攻击躲闪值 < 2 的攻击将被直接闪避；躲闪值 ≥ 2（如暗杀）可击穿'
      );
      spawnFloatText(visualId, '💨 躲闪值 2', 'buff');
      return;
    }

    if (skill.id === 'charge') {
      actor.chargeNextRound = true;
      const nextSpd = Math.round(actor.spd * 1.5);
      $('revealDesc').textContent = `蓄力「冲锋」（下回合移速 ${actor.spd} → ${nextSpd}）`;
      addLog(
        `${actor.name} 使用「${skill.name}」，下一回合移速将变为 ${nextSpd}（150%）！`,
        logSide
      );
      spawnFloatText(visualId, `⚡ 下回合速 ${nextSpd}`, 'buff');
      return;
    }

    if (skill.id === 'wind_chaser') {
      actor.windChaserThisRound = true;
      $('revealDesc').textContent = `开启「逐风」（本回合打移速 < ${getEffectiveSpd(actor)} 的敌人基础攻 +2）`;
      addLog(
        `🌪️ ${actor.name} 使用「${skill.name}」，本回合攻击移速低于自身(${getEffectiveSpd(actor)})的敌人时，基础攻击基数 +2！`,
        logSide
      );
      spawnFloatText(visualId, '🌪️ 逐风 +2基数', 'buff');
      return;
    }

    if (skill.id === 'mini_lightning') {
      const target = getUnitById(targetIds[0]);
      if (!target || !target.alive) {
        $('revealDesc').textContent = '目标已阵亡，「小闪电」引导落空。';
        addLog(`${actor.name} 尝试锁定「小闪电」，但目标已阵亡。`, logSide);
        return;
      }
      state.battle.pendingLightnings.push({
        id: `lt_${Math.floor(battleRand() * 1e6)}`,
        casterId: actor.id,
        casterSide: actor.side,
        targetId: target.id,
        snapshotAtk: actor.atk,
        triggerRound: state.battle.round + 1
      });
      $('revealDesc').textContent = `在 ${target.shortName} 头顶埋下雷云（下回合初 400% 伤害 + 攻速-2）`;
      addLog(
        `⚡ ${actor.name} 对 ${target.name} 施放「${skill.name}」！将在第 ${state.battle.round + 1} 回合最先降雷。`,
        'magic',
        `快照攻击 ${fmtNum(actor.atk)}×400%=${fmtNum(actor.atk * 4)} + 攻速-2｜若任一方提前阵亡将随机反噬己方！`
      );
      spawnFloatText(target.id, '⚡ 雷击锁定', 'magic');
      return;
    }

    // 骑士「追击」：300% → 斩杀随机 200% → 再斩杀随机 100%（至多 3 段）
    if (skill.id === 'pursuit') {
      const primary = getUnitById(targetIds[0]);
      if (!primary || !primary.alive || primary.mountedOnId !== null) {
        $('revealDesc').textContent = '目标已阵亡，「追击」落空。';
        addLog(`${actor.name} 使用「${skill.name}」，但目标已阵亡，攻击落空。`, logSide);
        return;
      }

      const stages = [
        { mult: 3.0, label: '二技能 · 追击(1段)' },
        { mult: 2.0, label: '追击连斩(2段)' },
        { mult: 1.0, label: '追击终斩(3段)' }
      ];
      const enemySide = actor.side === 'blue' ? 'red' : 'blue';
      let currentTarget = primary;

      for (let sIdx = 0; sIdx < stages.length; sIdx++) {
        if (!isBattleValid(token) || !actor.alive || !currentTarget || !currentTarget.alive) break;
        const st = stages[sIdx];
        state.battle.actingTargetIds = [currentTarget.id];
        state.battle.actingTargetKind = 'enemy';
        $('revealDesc').textContent = `对 ${currentTarget.shortName} 发动「${st.label}」(${Math.round(st.mult * 100)}%)`;

        const kAtk = computeKnightEffectiveBaseAtk(actor, currentTarget);
        const wasAlive = currentTarget.alive;
        applyDamageHit(actor, currentTarget, {
          name: st.label,
          id: 'pursuit',
          attackDodge: 1,
          multiplier: st.mult,
          overrideAtk: kAtk.atk,
          extraTag: kAtk.windBonus ? `逐风+2基数` : ''
        });
        renderBattle();

        const killed = wasAlive && !currentTarget.alive;
        if (!killed || sIdx === stages.length - 1) break;

        const nextEnemies = getAliveFieldUnits(enemySide);
        if (nextEnemies.length === 0) break;

        currentTarget = nextEnemies[Math.floor(battleRand() * nextEnemies.length)];
        addLog(
          `🐎 ${actor.name} 「追击」斩杀成功！触发下一段随机追击 → ${currentTarget.name}（${Math.round(stages[sIdx + 1].mult * 100)}%）！`,
          logSide
        );
        spawnFloatText(actor.id, `🐎 连斩 ${sIdx + 2}段!`, 'buff');
        await sleep(getAnimDelay(420));
      }
      return;
    }

    // 常规直接伤害类技能
    const validTargets = targetIds.map(getUnitById).filter((t) => t && t.alive && t.mountedOnId === null);
    if (validTargets.length === 0) {
      $('revealDesc').textContent = `目标均已阵亡，「${skill.name}」落空。`;
      addLog(`${actor.name} 使用「${skill.name}」，但目标已阵亡，攻击落空。`, logSide);
      return;
    }

    const targetNames = validTargets.map((t) => t.shortName).join('、');
    $('revealDesc').textContent = `对 ${targetNames} 发动「${skill.name}」`;

    for (const target of validTargets) {
      if (!target.alive) continue;
      let mult = skill.multiplier;
      let extraTag = '';
      let overrideAtk = null;

      if (skill.id === 'bloodthirst' && target.hp < target.maxHp) {
        mult = skill.injuredMultiplier;
        extraTag = '残血触发250%';
      }

      if (actor.templateKey === 'knight') {
        const kAtk = computeKnightEffectiveBaseAtk(actor, target);
        if (kAtk.windBonus) {
          overrideAtk = kAtk.atk;
          extraTag = '逐风+2基数';
        }
      }

      applyDamageHit(actor, target, {
        name: skill.name,
        id: skill.id,
        attackDodge: skill.attackDodge ?? 1,
        multiplier: mult,
        overrideAtk,
        extraTag
      });
    }
  }

  function applyDamageHit(attacker, target, opts) {
    const attackDodge = opts.attackDodge ?? 1;
    const targetDodge = getEffectiveDodge(target);
    const hadTempDodge = target.tempDodge > 0;
    const steps = [];

    if (hadTempDodge) {
      target.tempDodge = 0;
    }

    if (attackDodge < targetDodge) {
      addLog(
        `💨 ${attacker ? attacker.name : '天雷'} 的「${opts.name}」被 ${target.name} 成功躲闪！`,
        attacker ? attacker.side : 'magic',
        `命中判定：攻击躲闪值 ${attackDodge} < 目标躲闪值 ${targetDodge}（躲闪态已消耗）`
      );
      spawnFloatText(target.id, 'MISS 躲闪!', 'miss');
      return { hit: false, hpLost: 0 };
    }
    steps.push(`命中(${attackDodge}≥${targetDodge}${hadTempDodge ? '·破闪' : ''})`);

    const atkVal = opts.overrideAtk !== null && opts.overrideAtk !== undefined ? opts.overrideAtk : attacker.atk;
    let dmg = calcScaledDamage(atkVal, opts.multiplier);
    steps.push(
      `基础 ${fmtNum(atkVal)}×${Math.round(opts.multiplier * 100)}%=${fmtNum(dmg)}` +
        (opts.extraTag ? `(${opts.extraTag})` : '')
    );

    // 格挡仅防御“敌人的单次攻击”（混乱友伤不消耗格挡）
    let blockedAmt = 0;
    const isEnemyAttack = !opts.isFriendlyFire && (!attacker || attacker.side !== target.side);
    if (target.blockActive && isEnemyAttack) {
      const maxBlock = target.atk * 3;
      blockedAmt = Math.min(dmg, maxBlock);
      dmg = Math.max(0, Math.round((dmg - maxBlock) * 10) / 10);
      target.blockActive = false;
      target.stats.dmgBlocked += blockedAmt;
      steps.push(`格挡-${fmtNum(maxBlock)}→${fmtNum(dmg)}`);
      spawnFloatText(target.id, `格挡 -${fmtNum(blockedAmt)}`, 'block');
    }

    if (target.templateKey === 'shieldbearer' && dmg > 0) {
      const before = dmg;
      dmg = Math.max(0, Math.round((dmg - 1) * 10) / 10);
      target.stats.dmgBlocked += Math.round((before - dmg) * 10) / 10;
      steps.push(`坚韧-1→${fmtNum(dmg)}`);
    }

    let shieldLost = 0;
    if (target.shield > 0 && dmg > 0) {
      shieldLost = Math.min(target.shield, dmg);
      target.shield = Math.max(0, Math.round((target.shield - shieldLost) * 10) / 10);
      dmg = Math.max(0, Math.round((dmg - shieldLost) * 10) / 10);
      steps.push(`护盾吸收 ${fmtNum(shieldLost)}`);
    }

    let hpLost = 0;
    if (dmg > 0) {
      hpLost = Math.min(target.hp, dmg);
      target.hp = Math.max(0, Math.round((target.hp - hpLost) * 10) / 10);
      steps.push(`生命 -${fmtNum(hpLost)} (剩 ${fmtNum(target.hp)})`);
    } else {
      steps.push('生命 -0');
    }

    const totalEffective = Math.round((shieldLost + hpLost) * 10) / 10;
    if (attacker && !opts.isFriendlyFire) {
      attacker.stats.dmgDealt = Math.round((attacker.stats.dmgDealt + totalEffective) * 10) / 10;
    }

    // 命中附加状态
    const notes = [];
    if (opts.id === 'taunt' && target.hp > 0 && attacker) {
      target.tauntedById = attacker.id;
      notes.push('被「嘲讽」锁定');
    }
    if (opts.id === 'magic_ball' && target.hp > 0) {
      target.spdModThisRound -= 2;
      notes.push(`本回合移速-2（当前速 ${getEffectiveSpd(target)}）`);
    }
    if (opts.id === 'curse_magic' && target.hp > 0 && attacker) {
      target.curses.push({ remaining: 4, casterId: attacker.id });
      notes.push('施加「诅咒魔法」（本回合后续每次受击上限 -1，最多 -4）');
    }
    if (opts.id === 'chaos_magic' && target.hp > 0) {
      target.confused = true;
      notes.push('陷入「混乱」（下次行动强制随机普攻友军含自身）');
    }
    if (attacker && attacker.templateKey === 'goblin' && hpLost > 0 && !opts.isFriendlyFire) {
      state.battle.aggressionRecords.push({
        goblinId: attacker.id,
        targetId: target.id
      });
      notes.push('触发「侵略」标记（下回合上限-2/+2）');
    }

    addLog(
      `${attacker ? attacker.name : '天雷'}「${opts.name}」命中 ${target.name}，造成 ${fmtNum(hpLost)} 点生命伤害` +
        (shieldLost > 0 ? `（破盾 ${fmtNum(shieldLost)}）` : '') +
        (notes.length > 0 ? `，${notes.join('，')}` : '') +
        '。',
      opts.isLightning || opts.isFriendlyFire ? 'magic' : attacker ? attacker.side : 'system',
      steps.join(' → ')
    );

    triggerHitShake(target.id);
    if (hpLost > 0) {
      spawnFloatText(target.id, `-${fmtNum(hpLost)} HP`, 'dmg');
    } else if (shieldLost > 0) {
      spawnFloatText(target.id, `-${fmtNum(shieldLost)} 盾`, 'shield');
    } else if (blockedAmt === 0) {
      spawnFloatText(target.id, '0 伤害', 'miss');
    }

    // 骑士「孤勇」命中敌方回血 2（满血 100% 溢出为护盾）
    if (attacker && attacker.alive && attacker.templateKey === 'knight' && attacker.loneHeroActive && target.side !== attacker.side) {
      const missing = Math.max(0, attacker.maxHp - attacker.hp);
      const healAmt = Math.min(2, missing);
      const overflowShield = Math.round((2 - healAmt) * 10) / 10;
      if (healAmt > 0) attacker.hp = Math.round((attacker.hp + healAmt) * 10) / 10;
      if (overflowShield > 0) attacker.shield = Math.round((attacker.shield + overflowShield) * 10) / 10;
      const healDesc =
        healAmt > 0 && overflowShield > 0
          ? `回血 +${fmtNum(healAmt)}、溢盾 +${fmtNum(overflowShield)}`
          : healAmt > 0
            ? `回血 +${fmtNum(healAmt)}`
            : `满血溢盾 +${fmtNum(overflowShield)}`;
      addLog(`🔥 ${attacker.name} 触发「孤勇」续航：${healDesc}（当前 ${fmtNum(attacker.hp)}/${fmtNum(attacker.maxHp)}，护盾 ${fmtNum(attacker.shield)}）。`, attacker.side);
      spawnFloatText(attacker.id, overflowShield > 0 && healAmt === 0 ? `+${fmtNum(overflowShield)} 溢盾` : `+2 孤勇`, 'buff');
    }

    // 哥布林萨满「诅咒魔法」后续受击扣上限（诅咒魔法这一次本身不算）
    if (opts.id !== 'curse_magic' && target.hp > 0 && target.curses.length > 0) {
      let totalDrain = 0;
      target.curses.forEach((c) => {
        if (c.remaining > 0) {
          c.remaining -= 1;
          totalDrain += 1;
        }
      });
      target.curses = target.curses.filter((c) => c.remaining > 0);
      if (totalDrain > 0) {
        modifyMaxHp(target, -totalDrain);
        addLog(
          `☠️ 「诅咒魔法」生效！${target.name} 受命中攻击，生命上限 -${totalDrain}（当前 ${fmtNum(target.hp)}/${fmtNum(target.maxHp)}）！`,
          'magic'
        );
        spawnFloatText(target.id, `-${totalDrain} 上限`, 'magic');
      }
    }

    if (target.hp <= 0 || target.maxHp <= 0) {
      handleUnitDeath(target, attacker);
    }

    return { hit: true, hpLost };
  }

  function handleUnitDeath(unit, killer = null) {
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

    if (killer && killer.side !== unit.side) killer.stats.kills += 1;
    state.battle.fallenThisRound.push(unit.id);

    state.battle.units.forEach((u) => {
      if (u.tauntedById === unit.id) u.tauntedById = null;
    });

    addLog(`💀 ${unit.name} 生命归零，阵亡退场！`, 'kill');

    // 哥布林萨满「哥布林魔法」标记触发：下回合初为标记方召唤 1 名哥布林
    if (unit.goblinMarkList && unit.goblinMarkList.length > 0) {
      const nextRound = state.battle.round + 1;
      unit.goblinMarkList.forEach((mk) => {
        state.battle.pendingSummons.push({
          side: mk.shamanSide,
          summonRound: nextRound,
          sourceName: mk.shamanName
        });
        addLog(
          `🔮 ${unit.name} 身上的「哥布林魔法」触发！第 ${nextRound} 回合初将为${mk.shamanSide === 'blue' ? '蓝方' : '红方'}召唤 1 名【哥布林】！`,
          mk.shamanSide
        );
      });
      unit.goblinMarkList = [];
    }

    // 座狼阵亡时，骑手翻身下马独立参战
    if (unit.riderId) {
      dismountRider(unit);
    }

    // 实时检查骑士「孤勇」激活条件
    refreshLoneHeroStates();
  }

  // =========================================================
  // 10. 回合末结算（训练 + 吞食）与新回合初结算（召唤 + 小闪电 + 侵略）
  // =========================================================
  async function finishRoundAndStartNext(token) {
    if (!isBattleValid(token)) return;
    const b = state.battle;
    addLog(`🌙 第 ${b.round} 回合所有角色攻速耗尽，进入回合末结算！`, 'round');

    const aliveAll = getAliveUnits();
    const trainingScope = getActiveSettings().trainingScope;

    if (trainingScope === 'self') {
      aliveAll.forEach((u) => {
        if (u.templateKey === 'swordsman') {
          u.atk += 1;
          u.trainingStacks += 1;
          addLog(`🔥 ${u.name} 触发被动「训练」，基础攻击 +1（当前攻击 ${fmtNum(u.atk)}）。`, u.side);
          spawnFloatText(u.id, '+1 ATK', 'buff');
        }
      });
    } else {
      ['blue', 'red'].forEach((side) => {
        const swordsmenCount = aliveAll.filter(
          (u) => u.side === side && u.templateKey === 'swordsman'
        ).length;
        if (swordsmenCount > 0) {
          aliveAll
            .filter((u) => u.side === side && u.factionKey === 'human')
            .forEach((u) => {
              u.atk += swordsmenCount;
              u.trainingStacks += swordsmenCount;
              spawnFloatText(u.id, `+${swordsmenCount} ATK`, 'buff');
            });
          addLog(
            `🔥 ${side === 'blue' ? '蓝方' : '红方'}剑士触发「训练」，己方全体人类基础攻击 +${swordsmenCount}！`,
            side
          );
        }
      });
    }

    const aliveOgres = getAliveFieldUnits().filter((u) => u.templateKey === 'ogre');
    for (const ogre of aliveOgres) {
      if (!isBattleValid(token)) return;
      const availableCorpses = b.fallenThisRound
        .map(getUnitById)
        .filter((c) => c && !c.alive && !c.devoured);
      if (availableCorpses.length === 0) break;

      const maxCap = Math.floor(ogre.initialMaxHp * 0.2);
      const isAiOgre = state.mode === 'pve' && ogre.side === 'red';

      let chosen = null;
      if (isAiOgre) {
        const aiDiff = getActiveAiDifficulty();
        const pick =
          aiDiff === 'easy'
            ? availableCorpses[Math.floor(battleRand() * availableCorpses.length)]
            : [...availableCorpses].sort((a, c) => (c.maxHp || c.initialMaxHp) - (a.maxHp || a.initialMaxHp))[0];
        const rawHalf = calcScaledDamage(pick.maxHp > 0 ? pick.maxHp : pick.initialMaxHp, 0.5);
        chosen = { corpse: pick, gain: Math.min(rawHalf, maxCap) };
      } else {
        renderBattle();
        chosen = await promptDevourChoice(ogre, availableCorpses, token);
        if (!isBattleValid(token)) return;
      }

      if (chosen && chosen.corpse) {
        chosen.corpse.devoured = true;
        modifyMaxHp(ogre, chosen.gain);
        ogre.devourStacks += chosen.gain;
        addLog(
          `🍖 ${ogre.name} 发动「吞食」吃掉了 ${chosen.corpse.name}，生命上限与当前生命 +${fmtNum(chosen.gain)}（当前 ${fmtNum(ogre.hp)}/${fmtNum(ogre.maxHp)}）！`,
          ogre.side,
          `获得阵亡者 50% 生命上限，单次封顶初始上限 20% (+${maxCap})`
        );
        spawnFloatText(ogre.id, `+${fmtNum(chosen.gain)} 上限`, 'buff');
      }
    }

    if (!isBattleValid(token)) return;
    b.fallenThisRound = [];
    getAliveUnits().forEach((u) => {
      u.ap = u.maxAp;
      u.usedSkillsThisRound = {};
      u.tauntedById = null;
      u.spdModThisRound = 0;
      u.windChaserThisRound = false;
      u.curses = []; // 诅咒持续到本回合结束
      // 注意：u.confused（混乱魔法）明确“可跨回合”，不在此清空！
      if (u.chargeNextRound) {
        u.spdMultThisRound = 1.5;
        u.chargeNextRound = false;
        addLog(`💨 ${u.name} 「冲锋」生效！本回合移速提升至 ${getEffectiveSpd(u)}！`, u.side);
      } else {
        u.spdMultThisRound = 1.0;
      }
    });

    b.round += 1;
    b.phase = 1;
    renderBattle();
    await sleep(getAnimDelay(600));
    if (!isBattleValid(token)) return;

    const ended = await resolveRoundStartTriggers(token);
    if (ended || !isBattleValid(token)) return;

    await beginPhase(token, true);
  }

  async function resolveRoundStartTriggers(token) {
    if (!isBattleValid(token)) return true;
    const b = state.battle;

    // A. 哥布林魔法召唤（下回合初我方获得一个【哥布林】单位）
    const dueSummons = b.pendingSummons.filter((s) => s.summonRound === b.round);
    b.pendingSummons = b.pendingSummons.filter((s) => s.summonRound !== b.round);

    if (dueSummons.length > 0) {
      for (const sm of dueSummons) {
        b.summonCounter += 1;
        const newGoblin = createUnitInstance('goblin', sm.side, 90 + b.summonCounter, 2, `召唤${b.summonCounter}`);
        b.units.push(newGoblin);
        addLog(
          `🔮 「哥布林魔法」召唤生效！${sm.side === 'blue' ? '蓝方' : '红方'}获得全新单位【${newGoblin.name}】（15 HP / 2 攻 / 4 攻速 / 6 移速）！`,
          sm.side
        );
      }
      refreshLoneHeroStates();
      renderBattle();
      await sleep(getAnimDelay(500));
      if (!isBattleValid(token)) return true;
    }

    // B. 魔法学徒「小闪电」（移速正无穷）
    const dueLightnings = b.pendingLightnings.filter((l) => l.triggerRound === b.round);
    b.pendingLightnings = b.pendingLightnings.filter((l) => l.triggerRound !== b.round);

    if (dueLightnings.length > 0) {
      addLog(`⚡ 第 ${b.round} 回合初触发「小闪电」（移速 = +∞）！`, 'magic');
      $('revealCallout').classList.remove('hidden');

      for (const lt of dueLightnings) {
        if (!isBattleValid(token)) return true;
        const caster = getUnitById(lt.casterId);
        const origTarget = getUnitById(lt.targetId);
        const backlash = !caster || !caster.alive || !origTarget || !origTarget.alive;

        let finalTarget = origTarget;
        if (backlash) {
          const ownPool = getAliveFieldUnits(lt.casterSide);
          if (ownPool.length === 0) continue;
          finalTarget = ownPool[Math.floor(battleRand() * ownPool.length)];
          addLog(
            `⚠️ 「小闪电」反噬触发！因施法者或原目标提前阵亡，雷电失控劈向己方 ${finalTarget.name}！`,
            'kill'
          );
        }

        b.actingUnitId = caster && caster.alive ? caster.id : null;
        b.actingTargetIds = [finalTarget.id];
        b.actingTargetKind = 'enemy';

        setRevealDirection(null, 'enemy');
        $('revealStepTag').textContent = '回合初 · 移速 +∞';
        $('revealActor').textContent = backlash ? '⚡ 失控反噬 · 小闪电' : `⚡ ${caster.name} · 小闪电`;
        $('revealDesc').textContent = `劈向 ${finalTarget.shortName}（400% 快照伤害 + 本回合攻速 -2）`;

        const res = applyDamageHit(caster, finalTarget, {
          name: backlash ? '小闪电(反噬)' : '小闪电',
          id: 'mini_lightning',
          attackDodge: 1,
          multiplier: 4.0,
          overrideAtk: lt.snapshotAtk,
          isLightning: true
        });

        if (res.hit && finalTarget.alive) {
          const beforeAp = finalTarget.ap;
          finalTarget.ap = Math.max(0, finalTarget.ap - 2);
          addLog(
            `⚡ ${finalTarget.name} 被小闪电麻痹，本回合攻速 -2（${beforeAp} → ${finalTarget.ap}）！`,
            'magic'
          );
          spawnFloatText(finalTarget.id, '-2 攻速', 'magic');
        }

        renderBattle();
        const winner = checkVictory();
        if (winner) {
          finishBattle(winner);
          return true;
        }
        await waitResolutionStep(780, token);
      }

      if (!isBattleValid(token)) return true;
      b.actingUnitId = null;
      b.actingTargetIds = [];
      b.actingTargetKind = null;
      $('revealCallout').classList.add('hidden');
      renderBattle();
    }

    // C. 哥布林被动「侵略」
    if (b.aggressionRecords.length > 0) {
      const seenPairs = new Set();
      const uniquePairs = [];
      b.aggressionRecords.forEach((rec) => {
        const key = `${rec.goblinId}::${rec.targetId}`;
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          uniquePairs.push(rec);
        }
      });
      b.aggressionRecords = [];

      for (const pair of uniquePairs) {
        const goblin = getUnitById(pair.goblinId);
        const target = getUnitById(pair.targetId);
        if (!goblin || !target) continue;
        const parts = [];
        if (target.alive) {
          modifyMaxHp(target, -2);
          parts.push(`${target.name} 生命上限 -2（${fmtNum(target.hp)}/${fmtNum(target.maxHp)}）`);
          spawnFloatText(target.id, '-2 上限', 'dmg');
        }
        if (goblin.alive) {
          modifyMaxHp(goblin, +2);
          goblin.aggressionStacks += 2;
          parts.push(`${goblin.name} 生命上限 +2（${fmtNum(goblin.hp)}/${fmtNum(goblin.maxHp)}）`);
          const gVis = goblin.mountedOnId ? goblin.mountedOnId : goblin.id;
          spawnFloatText(gVis, '+2 上限', 'buff');
        }
        if (parts.length > 0) {
          addLog(`🩸 哥布林被动「侵略」结算：${parts.join('；')}。`, goblin.side, '直接改变数值，不算作伤害');
        }
        if (target.alive && target.maxHp <= 0) {
          handleUnitDeath(target, goblin);
        }
      }

      renderBattle();
      const winner = checkVictory();
      if (winner) {
        finishBattle(winner);
        return true;
      }
      await sleep(getAnimDelay(550));
    }

    return !isBattleValid(token);
  }

  function checkVictory() {
    if (!state.battle || state.battle.cancelled) return null;
    const blueAlive = getAliveUnits('blue').length;
    const redAlive = getAliveUnits('red').length;
    if (blueAlive === 0 && redAlive === 0) return 'draw';
    if (redAlive === 0) return 'blue';
    if (blueAlive === 0) return 'red';
    return null;
  }

  function finishBattle(winner) {
    const b = state.battle;
    if (!b || b.cancelled) return;
    b.stage = 'finished';
    b.winner = winner;
    b.actingUnitId = null;
    b.actingTargetIds = [];
    b.actingTargetKind = null;
    $('revealCallout').classList.add('hidden');
    renderBattle();

    const diffInfo = AI_DIFFICULTIES[b.aiDifficulty] || AI_DIFFICULTIES.normal;
    const titleMap = {
      blue: state.mode === 'pve' ? `蓝方击败了 ${diffInfo.short} AI！` : '蓝方阵营获胜！',
      red: state.mode === 'pve' ? `红方 AI（${diffInfo.short}）获胜！` : '红方阵营获胜！',
      draw: '双方同归于尽，平局！'
    };

    $('victoryIcon').textContent = winner === 'blue' ? '🏆' : winner === 'red' ? '⚔️' : '⚖️';
    $('victoryTitle').textContent = titleMap[winner];
    $('victorySummary').textContent =
      `${state.mode === 'pve' ? `挑战难度：${diffInfo.label} · ` : ''}历经 ${b.round} 个回合（第 ${b.phase} 轮）· 共结算 ${b.totalActionsResolved} 次行动 · 种子 #${b.seedLabel}。`;

    const statsEl = $('victoryStats');
    statsEl.innerHTML = '';
    b.units.forEach((u) => {
      const row = document.createElement('div');
      row.innerHTML = `<strong>${u.name}</strong>：输出 ${fmtNum(u.stats.dmgDealt)} / 减伤 ${fmtNum(u.stats.dmgBlocked)} / 击杀 ${u.stats.kills}`;
      statsEl.appendChild(row);
    });

    addLog(`🏁 战斗结束：${titleMap[winner]}`, 'system');
    $('victoryModal').classList.remove('hidden');
  }

  // =========================================================
  // 11. 增量 DOM 渲染与飘字/抖动动效
  // =========================================================
  function spawnFloatText(unitId, text, cls) {
    const card = document.querySelector(`.unit-card[data-unit-id="${unitId}"]`);
    if (!card) return;
    const layer = card.querySelector('.float-layer') || card;
    const ft = document.createElement('div');
    ft.className = `float-text ${cls}`;
    ft.textContent = text;
    const existingCount = layer.querySelectorAll('.float-text').length;
    if (existingCount > 0) {
      ft.style.top = `${8 + existingCount * 22}px`;
    }
    layer.appendChild(ft);
    setTimeout(() => ft.remove(), 1200);
  }

  function triggerHitShake(unitId) {
    if (prefersReducedMotion()) return;
    const card = document.querySelector(`.unit-card[data-unit-id="${unitId}"]`);
    if (!card) return;
    card.classList.remove('hit-shake');
    void card.offsetWidth;
    card.classList.add('hit-shake');
    clearTimeout(card._shakeTimer);
    card._shakeTimer = setTimeout(() => card.classList.remove('hit-shake'), 420);
  }

  function createUnitCardElement(unit) {
    const card = document.createElement('div');
    card.className = `unit-card ${unit.side}`;
    card.dataset.unitId = unit.id;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');

    card.innerHTML = `
      <div class="float-layer" aria-hidden="true"></div>
      <div class="target-ping-badge hidden"></div>
      <div class="unit-top">
        <div class="unit-identity">
          <div class="unit-avatar"></div>
          <div>
            <div class="unit-name"></div>
            <div class="unit-sub"></div>
          </div>
        </div>
        <div class="ap-pips"></div>
      </div>
      <div class="hp-row">
        <span class="hp-text"></span>
        <span class="shield-text"></span>
      </div>
      <div class="bars-stack">
        <div class="shield-bar-shell hidden"><div class="bar-shield" style="width:0%"></div></div>
        <div class="bar-shell"><div class="bar-hp" style="width:100%"></div></div>
      </div>
      <div class="stats-strip"></div>
      <div class="rider-box hidden"></div>
      <div class="status-tags"></div>
      <div class="intent-pill hidden"></div>
    `;

    card.addEventListener('click', () => handleUnitCardClick(unit.id));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleUnitCardClick(unit.id);
      }
    });
    return card;
  }

  function patchUnitCardElement(card, u, ctx) {
    const { b, planningSide, pendingSkill, legalTargetIds } = ctx;
    const rider = u.riderId ? getUnitById(u.riderId) : null;
    const hasAliveRider = Boolean(rider && rider.alive);
    const canUnitOrRiderAct = u.ap > 0 || (hasAliveRider && rider.ap > 0);

    card.classList.toggle('dead', !u.alive);
    card.classList.toggle('exhausted', u.alive && !canUnitOrRiderAct);
    card.classList.toggle('selected', b.selectedCardId === u.id);
    card.classList.toggle('acting-now', b.actingUnitId === u.id);

    const isBeingTargeted = b.stage === 'resolving' && b.actingTargetIds.includes(u.id);
    const isHitTarget = isBeingTargeted && b.actingTargetKind === 'enemy';
    const isBuffTarget = isBeingTargeted && (b.actingTargetKind === 'ally' || b.actingTargetKind === 'self');
    card.classList.toggle('being-hit', isHitTarget);
    card.classList.toggle('being-buffed', isBuffTarget);

    const pingEl = card.querySelector('.target-ping-badge');
    if (isHitTarget) {
      pingEl.className = 'target-ping-badge';
      pingEl.textContent = '🎯 承受攻击';
    } else if (isBuffTarget && b.actingUnitId !== u.id) {
      pingEl.className = 'target-ping-badge buff';
      pingEl.textContent = '🛡️ 接收增益';
    } else {
      pingEl.className = 'target-ping-badge hidden';
    }

    let isPicked = false;
    let isTargetEnemy = false;
    let isTargetAlly = false;
    let isForbidden = false;
    if (pendingSkill && u.alive) {
      if (b.pendingTargets.includes(u.id)) {
        isPicked = true;
      } else if (legalTargetIds.includes(u.id)) {
        if (pendingSkill.targetType === 'ally_single') isTargetAlly = true;
        else isTargetEnemy = true;
      } else if (
        (pendingSkill.targetType.startsWith('enemy') && u.side !== planningSide) ||
        (pendingSkill.targetType === 'ally_single' && u.side === planningSide)
      ) {
        isForbidden = true;
      }
    }
    card.classList.toggle('target-picked', isPicked);
    card.classList.toggle('targetable-enemy', isTargetEnemy);
    card.classList.toggle('targetable-ally', isTargetAlly);
    card.classList.toggle('target-forbidden', isForbidden);
    card.setAttribute('aria-disabled', !u.alive || isForbidden ? 'true' : 'false');

    card.querySelector('.unit-avatar').textContent = hasAliveRider ? '🐺' : u.avatar;
    card.querySelector('.unit-name').textContent = `${u.name}${hasAliveRider ? ' · 狼骑' : ''}`;
    card.querySelector('.unit-sub').textContent = `${u.factionTag} · ${u.cost}费`;

    const apEl = card.querySelector('.ap-pips');
    apEl.title = `当前剩余攻速 ${u.ap}/${u.maxAp}`;
    let pipsHtml = '<span class="ap-label">攻速</span>';
    for (let i = 0; i < u.maxAp; i++) {
      pipsHtml += `<span class="ap-pip ${i < u.ap ? 'filled' : ''}"></span>`;
    }
    if (apEl._lastHtml !== pipsHtml) {
      apEl.innerHTML = pipsHtml;
      apEl._lastHtml = pipsHtml;
    }

    card.querySelector('.hp-text').textContent = `❤️ ${fmtNum(u.hp)} / ${fmtNum(u.maxHp)}`;
    card.querySelector('.shield-text').textContent = u.shield > 0 ? `🛡️ 护盾 ${fmtNum(u.shield)}` : '';

    const hpPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100)) : 0;
    const shieldPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.shield / u.maxHp) * 100)) : 0;
    card.querySelector('.bar-hp').style.width = `${hpPct}%`;

    const shieldShell = card.querySelector('.shield-bar-shell');
    const shieldBar = card.querySelector('.bar-shield');
    if (u.shield > 0) {
      shieldShell.classList.remove('hidden');
      shieldBar.style.width = `${shieldPct}%`;
    } else {
      shieldBar.style.width = '0%';
      shieldShell.classList.add('hidden');
    }

    const effSpd = getEffectiveSpd(u);
    const effDodge = getEffectiveDodge(u);
    const spdClass = effSpd > u.spd ? 'buffed' : effSpd < u.spd ? 'debuffed' : '';
    const statsHtml = `
      <span class="stat-chip">⚔️ 攻 <strong>${fmtNum(u.atk)}</strong></span>
      <span class="stat-chip ${spdClass}">💨 移速 <strong>${effSpd}</strong></span>
      <span class="stat-chip">⚡ 攻速 <strong>${u.ap}/${u.maxAp}</strong></span>
      <span class="stat-chip ${effDodge > 0 ? 'buffed' : ''}">🪶 闪避 <strong>${effDodge}</strong></span>
    `;
    const statsEl = card.querySelector('.stats-strip');
    if (statsEl._lastHtml !== statsHtml) {
      statsEl.innerHTML = statsHtml;
      statsEl._lastHtml = statsHtml;
    }

    // 骑手框（支持哥布林或哥布林萨满）
    const riderBox = card.querySelector('.rider-box');
    if (hasAliveRider) {
      const rRightBadge =
        rider.templateKey === 'goblin'
          ? `<span class="status-badge passive">🩸 侵略 +${rider.aggressionStacks}</span>`
          : `<span class="status-badge passive">🔮 萨满骑手</span>`;
      const rNote = rider.templateKey === 'goblin' ? ' · 禁躲闪' : ' · 诅咒/混乱';
      const rHtml = `
        <div>
          <div class="rider-title">${rider.avatar} 骑手：${rider.shortName}（免伤/免控）</div>
          <div class="rider-meta">❤️ ${fmtNum(rider.hp)}/${fmtNum(rider.maxHp)} · ⚔️ 攻 ${fmtNum(rider.atk)} · ⚡ 攻速 ${rider.ap}/${rider.maxAp}${rNote}</div>
        </div>
        ${rRightBadge}
      `;
      riderBox.classList.remove('hidden');
      if (riderBox._lastHtml !== rHtml) {
        riderBox.innerHTML = rHtml;
        riderBox._lastHtml = rHtml;
      }
    } else {
      riderBox.classList.add('hidden');
    }

    // 状态标签
    const badges = [];
    if (!u.alive) {
      badges.push(`<span class="status-badge dead-tag">${u.devoured ? '🍖 已被吞食' : '☠️ 已阵亡'}</span>`);
    } else {
      if (u.loneHeroActive) {
        badges.push('<span class="status-badge lone-hero">🔥 孤勇觉醒 (+1全能/命中回2)</span>');
      }
      if (u.windChaserThisRound) {
        badges.push('<span class="status-badge charge">🌪️ 逐风 (+2基数)</span>');
      }
      if (u.blockActive) {
        badges.push(`<span class="status-badge block">🛡️ 格挡中 (-${fmtNum(u.atk * 3)})</span>`);
      }
      if (u.tempDodge >= 2) {
        badges.push('<span class="status-badge dodge">💨 躲闪态 (闪避值 2)</span>');
      }
      const taunter = getActiveTaunter(u);
      if (taunter) {
        badges.push(`<span class="status-badge taunt">💢 被嘲讽 → ${taunter.shortName}</span>`);
      }
      if (u.confused) {
        badges.push('<span class="status-badge chaos">🌀 混乱中 (下次乱打友军)</span>');
      }
      if (u.curses.length > 0) {
        const totalRem = u.curses.reduce((s, c) => s + c.remaining, 0);
        badges.push(`<span class="status-badge curse">☠️ 被诅咒 (余 ${totalRem} 次受击-1上限)</span>`);
      }
      if (u.goblinMarkList.length > 0) {
        badges.push(`<span class="status-badge goblin-mark">🔮 哥布林标记 (${u.goblinMarkList.length})</span>`);
      }
      if (u.spdModThisRound < 0) {
        badges.push(`<span class="status-badge debuff">❄️ 移速 ${u.spdModThisRound}</span>`);
      }
      if (u.spdMultThisRound > 1) {
        badges.push('<span class="status-badge charge">💨 冲锋 150% 移速</span>');
      }
      if (u.chargeNextRound) {
        badges.push('<span class="status-badge charge">⚡ 下回合冲锋</span>');
      }
      const incomingLt = b.pendingLightnings.filter((l) => l.targetId === u.id);
      if (incomingLt.length > 0) {
        badges.push(`<span class="status-badge lightning">⚡ 雷击预警 (${incomingLt.length})</span>`);
      }

      if (u.templateKey === 'swordsman') {
        badges.push(`<span class="status-badge passive">🔥 训练 +${u.trainingStacks} ATK</span>`);
      } else if (u.templateKey === 'shieldbearer') {
        badges.push('<span class="status-badge passive">💎 坚韧 伤-1</span>');
      } else if (u.templateKey === 'mage_apprentice') {
        badges.push('<span class="status-badge passive">🎲 不靠谱的魔法</span>');
      } else if (u.templateKey === 'knight' && !u.loneHeroActive) {
        badges.push('<span class="status-badge passive">🐎 孤勇待机</span>');
      } else if (u.templateKey === 'goblin') {
        badges.push(`<span class="status-badge passive">🩸 侵略 +${u.aggressionStacks} 上限</span>`);
      } else if (u.templateKey === 'goblin_shaman') {
        badges.push('<span class="status-badge passive">🔮 哥布林魔法</span>');
      } else if (u.templateKey === 'ogre') {
        badges.push(`<span class="status-badge passive">🍖 吞食 +${u.devourStacks} 上限</span>`);
      } else if (u.templateKey === 'wolf' && !hasAliveRider) {
        badges.push('<span class="status-badge passive">🐺 独立座狼</span>');
      }
    }
    const tagsHtml = badges.join('');
    const tagsEl = card.querySelector('.status-tags');
    if (tagsEl._lastHtml !== tagsHtml) {
      tagsEl.innerHTML = tagsHtml;
      tagsEl._lastHtml = tagsHtml;
    }

    // 意图标签
    const intentEl = card.querySelector('.intent-pill');
    if (!u.alive) {
      intentEl.className = 'intent-pill hidden';
    } else if (!canUnitOrRiderAct && b.stage !== 'resolving') {
      intentEl.className = 'intent-pill';
      const h = '<div class="intent-line"><span>💤 本回合攻速耗尽，待机至下回合</span></div>';
      if (intentEl._lastHtml !== h) {
        intentEl.innerHTML = h;
        intentEl._lastHtml = h;
      }
    } else if (b.stage === 'resolving' || planningSide === u.side) {
      const lines = [];
      const actorsForCard = hasAliveRider ? [u, rider] : [u];
      let allPlanned = true;
      actorsForCard.forEach((act) => {
        if (act.ap <= 0 && b.stage !== 'resolving') {
          lines.push(`<div class="intent-line"><span>${act.avatar} ${act.shortName}</span><span>💤 攻速耗尽</span></div>`);
          return;
        }
        const plan = b.plans[act.side][act.id];
        if (plan) {
          if (plan.skillId === 'confused_attack') {
            lines.push(`<div class="intent-line"><span>🌀 ${hasAliveRider ? act.avatar + ' ' : ''}混乱失控</span><span>→ 随机友军(含自身)</span></div>`);
          } else {
            const sk = getSkillDef(act, plan.skillId);
            const tNames = plan.targets.map((tid) => getUnitById(tid)?.shortName || '?').join('、');
            const prefix = b.stage === 'resolving' ? '🃏' : '✓';
            lines.push(
              `<div class="intent-line"><span>${prefix} ${hasAliveRider ? act.avatar + ' ' : ''}${sk.name}</span><span>→ ${tNames}</span></div>`
            );
          }
        } else {
          allPlanned = false;
          lines.push(`<div class="intent-line"><span>⏳ ${hasAliveRider ? act.avatar + ' ' + act.shortName + ' ' : ''}待分配指令…</span></div>`);
        }
      });
      intentEl.className = `intent-pill ${allPlanned ? 'planned' : ''}`;
      const h = lines.join('');
      if (intentEl._lastHtml !== h) {
        intentEl.innerHTML = h;
        intentEl._lastHtml = h;
      }
    } else {
      intentEl.className = 'intent-pill secret';
      const h = '<div class="intent-line"><span>🔒 敌方意图保密（开牌后揭晓）</span></div>';
      if (intentEl._lastHtml !== h) {
        intentEl.innerHTML = h;
        intentEl._lastHtml = h;
      }
    }
  }

  function syncFactionUnitCards(container, fieldUnits, ctx) {
    const existingById = new Map();
    Array.from(container.children).forEach((el) => {
      if (el.dataset && el.dataset.unitId) {
        existingById.set(el.dataset.unitId, el);
      }
    });

    const keepIds = new Set(fieldUnits.map((u) => u.id));
    existingById.forEach((el, id) => {
      if (!keepIds.has(id)) el.remove();
    });

    fieldUnits.forEach((u, index) => {
      let card = existingById.get(u.id);
      if (!card) {
        card = createUnitCardElement(u);
      }
      patchUnitCardElement(card, u, ctx);
      const currentAtIndex = container.children[index];
      if (currentAtIndex !== card) {
        container.insertBefore(card, currentAtIndex || null);
      }
    });
  }

  function renderDelayedBar() {
    const b = state.battle;
    const bar = $('delayedBar');
    const list = $('delayedList');
    if (!b || (b.pendingLightnings.length === 0 && b.pendingSummons.length === 0)) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    list.innerHTML = '';

    b.pendingSummons.forEach((sm) => {
      const chip = document.createElement('span');
      chip.className = 'delayed-chip';
      chip.textContent = `🔮 第 ${sm.summonRound} 回合初：${sm.side === 'blue' ? '蓝方' : '红方'}召唤【哥布林】`;
      list.appendChild(chip);
    });

    b.pendingLightnings.forEach((lt) => {
      const c = getUnitById(lt.casterId);
      const t = getUnitById(lt.targetId);
      const risk = !c?.alive || !t?.alive;
      const chip = document.createElement('span');
      chip.className = `delayed-chip ${risk ? 'backlash' : ''}`;
      chip.textContent = risk
        ? `⚠️ 反噬预警：${c?.name || '?'} 的小闪电（${fmtNum(lt.snapshotAtk * 4)} 伤 + 攻速-2）将随机劈向己方！`
        : `⚡ 第 ${lt.triggerRound} 回合初：${c?.name} → ${t?.name}（${fmtNum(lt.snapshotAtk * 4)} 伤 + 攻速-2）`;
      list.appendChild(chip);
    });
  }

  function renderBattle() {
    const b = state.battle;
    if (!b || b.cancelled) return;

    $('roundNum').textContent = b.round;
    $('phaseNum').textContent = b.phase;
    $('tieBreakerBadge').textContent = b.tieFirstSide === 'blue' ? '蓝方优先' : '红方优先';

    const stageLabels = {
      setup_mount: '开局编组',
      planning_blue: '蓝方暗选中',
      planning_red: '红方暗选中',
      pvp_handoff: '暗牌视角切换',
      resolving: '开牌结算中',
      finished: '战斗结束'
    };
    $('phaseStage').textContent = stageLabels[b.stage] || '';

    renderTimeline();
    renderDelayedBar();

    const planningSide = getCurrentPlanningSide();
    $('blueFactionStatus').textContent =
      b.stage === 'planning_blue'
        ? '正在暗选'
        : b.stage === 'planning_red' || b.stage === 'pvp_handoff'
          ? '🔒 已暗选锁定'
          : b.stage === 'resolving'
            ? '结算中'
            : '待机';

    $('redFactionStatus').textContent =
      b.stage === 'planning_red'
        ? '正在暗选'
        : b.stage === 'planning_blue'
          ? state.mode === 'pve'
            ? '🔒 同步暗选中'
            : '等待蓝方'
          : b.stage === 'resolving'
            ? '结算中'
            : '待机';

    let legalTargetIds = [];
    let pendingSkill = null;
    if (planningSide && b.selectedActorId && b.pendingSkillId) {
      const actor = getUnitById(b.selectedActorId);
      pendingSkill = getSkillDef(actor, b.pendingSkillId);
      legalTargetIds = getLegalTargetsForSkill(actor, pendingSkill, b.pendingTargets);
    }

    if (b.stage === 'planning_blue' || b.stage === 'planning_red') {
      const sideText = planningSide === 'blue' ? '蓝方' : '红方';
      if (pendingSkill) {
        const actor = getUnitById(b.selectedActorId);
        const taunter = actor.mountedOnId ? null : getActiveTaunter(actor);
        if (pendingSkill.targetType === 'enemy_multi_2') {
          const maxNeed = Math.min(2, getAliveFieldUnits(actor.side === 'blue' ? 'red' : 'blue').length);
          const tauntHint = taunter ? `（已被 ${taunter.shortName} 嘲讽，目标中必须包含该盾卫！）` : '';
          $('bannerText').textContent =
            `为 ${actor.name} 的「${pendingSkill.name}」选择目标（已选 ${b.pendingTargets.length}/${maxNeed}）${tauntHint}`;
        } else if (pendingSkill.targetType === 'ally_single') {
          $('bannerText').textContent = `为 ${actor.name} 的「${pendingSkill.name}」点击一名己方目标（含自身）。`;
        } else {
          const tauntHint = taunter ? `（已被 ${taunter.shortName} 嘲讽，只能锁定该盾卫）` : '';
          $('bannerText').textContent = `为 ${actor.name} 的「${pendingSkill.name}」点击一名敌方目标${tauntHint}。`;
        }
      } else {
        $('bannerText').textContent = `${sideText}暗选阶段：请为所有有剩余攻速的角色分配指令（支持快捷键 1-3 / Tab / Enter），确认后同步开牌！`;
      }
    }

    const ctx = { b, planningSide, pendingSkill, legalTargetIds };
    syncFactionUnitCards($('blueUnits'), getFieldUnits('blue'), ctx);
    syncFactionUnitCards($('redUnits'), getFieldUnits('red'), ctx);

    renderCommandDock();
  }

  function renderTimeline() {
    const b = state.battle;
    const track = $('timelineTrack');
    track.innerHTML = '';

    const sorted = getSortedTurnOrder(getAliveFieldUnits());
    sorted.forEach((u) => {
      const rider = u.riderId ? getUnitById(u.riderId) : null;
      const canAct = u.ap > 0 || Boolean(rider && rider.alive && rider.ap > 0);
      const node = document.createElement('div');
      const cls = ['timeline-node', u.side];
      if (!canAct && b.stage !== 'resolving') cls.push('exhausted');
      if (b.actingUnitId === u.id) cls.push('acting');
      node.className = cls.join(' ');
      node.innerHTML = `
        <span>${u.avatar}${rider && rider.alive ? rider.avatar : ''} ${u.name}</span>
        <span class="timeline-spd">速${getEffectiveSpd(u)}</span>
      `;
      track.appendChild(node);
    });
  }

  function renderCommandDock() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    const deck = $('skillDeck');
    const brief = $('activeUnitBrief');
    const mountTabs = $('mountActorTabs');

    if (!side) {
      brief.innerHTML =
        '<div class="brief-title">结算演出 / 编组进行中…</div><div class="brief-sub">可勾选顶部「逐条步进」逐拍观察每一步算式与目标指向。</div>';
      mountTabs.classList.add('hidden');
      deck.innerHTML = '';
      $('readySummary').innerHTML = '状态：<strong>处理中</strong>';
      $('btnCommitPhase').disabled = true;
      $('btnAutoFill').disabled = true;
      $('btnClearPlans').disabled = true;
      $('btnUndoPlan').disabled = true;
      $('btnRepeatLast').disabled = true;
      return;
    }

    const required = getRequiredPlanActors(side);
    const plannedCount = required.filter((u) => Boolean(b.plans[side][u.id])).length;
    $('readySummary').innerHTML = `${side === 'blue' ? '蓝方' : '红方'}已就绪：<strong>${plannedCount} / ${required.length}</strong>`;

    const hasUndo = b.planHistory.some((h) => {
      const u = getUnitById(h.unitId);
      return h.side === side && b.plans[side][h.unitId] && u && !u.confused;
    });
    const hasPrev = Object.keys(b.lastPhasePlans[side] || {}).length > 0 && plannedCount < required.length;

    $('btnAutoFill').disabled = false;
    $('btnClearPlans').disabled = !hasUndo && plannedCount === 0;
    $('btnUndoPlan').disabled = !hasUndo;
    $('btnRepeatLast').disabled = !hasPrev;
    $('btnCommitPhase').disabled = plannedCount < required.length;
    $('btnCommitPhase').textContent =
      state.mode === 'pvp' && side === 'blue' && getRequiredPlanActors('red').length > 0
        ? '🔒 锁定蓝方暗牌 → 交由红方'
        : '🔒 锁定本轮指令并开牌';

    const cardUnit = getUnitById(b.selectedCardId);
    const actor = getUnitById(b.selectedActorId);
    if (!actor || actor.side !== side || actor.ap <= 0) {
      brief.innerHTML =
        '<div class="brief-title">请选择一名有剩余攻速的己方角色</div><div class="brief-sub">点击上方己方卡片或按 Tab 切换编排对象。</div>';
      mountTabs.classList.add('hidden');
      deck.innerHTML = '';
      return;
    }

    if (cardUnit && cardUnit.riderId) {
      const rider = getUnitById(cardUnit.riderId);
      if (rider && rider.alive) {
        mountTabs.classList.remove('hidden');
        mountTabs.innerHTML = '';
        [cardUnit, rider].forEach((sub) => {
          const tBtn = document.createElement('button');
          tBtn.type = 'button';
          const hasPlan = Boolean(b.plans[side][sub.id]);
          tBtn.className = `mount-tab-btn ${b.selectedActorId === sub.id ? 'active' : ''} ${hasPlan ? 'done-tab' : ''}`;
          tBtn.disabled = sub.ap <= 0;
          tBtn.textContent = `${sub.avatar} ${sub.mountedOnId ? '骑手·' : ''}${sub.shortName} (剩${sub.ap}攻速) ${hasPlan ? '✓' : '⏳'}`;
          tBtn.addEventListener('click', () => {
            b.selectedActorId = sub.id;
            b.pendingSkillId = null;
            b.pendingTargets = [];
            renderBattle();
          });
          mountTabs.appendChild(tBtn);
        });
      } else {
        mountTabs.classList.add('hidden');
      }
    } else {
      mountTabs.classList.add('hidden');
    }

    const taunter = actor.mountedOnId ? null : getActiveTaunter(actor);
    const speedDisplay = actor.mountedOnId
      ? getEffectiveSpd(getUnitById(actor.mountedOnId))
      : getEffectiveSpd(actor);

    brief.innerHTML = `
      <div class="brief-title">${actor.avatar} 正在为「${actor.name}${actor.mountedOnId ? ' (骑乘中)' : ''}」编排指令（剩 ${actor.ap} 攻速 · 移速 ${speedDisplay}）</div>
      <div class="brief-sub">${
        actor.confused
          ? '🌀 当前处于【混乱】状态：无法自主行动，本轮已自动锁定为随机普攻一名含自身在内的队友！'
          : taunter
            ? `⚠️ 当前被【${taunter.name}】嘲讽：单体攻击必须锁定该盾卫，群体攻击目标必须包含该盾卫！`
            : actor.templateKey === 'mage_apprentice'
              ? '提示：普攻稳定；技能触发「不靠谱的魔法」(1/3省攻速 / 1/3正常 / 1/3失效不耗攻速)。'
              : '按 1/2/3 或点击下方招式后选择目标；无分支目标的招式将直接锁定。'
      }</div>
    `;

    deck.innerHTML = '';
    const tpl = UNIT_TEMPLATES[actor.templateKey];
    tpl.skills.forEach((skill, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const used = actor.usedSkillsThisRound[skill.id] || 0;
      const limit = getSkillLimit(skill);
      const usable = canUseSkill(actor, skill);
      const currentPlan = b.plans[side][actor.id];
      const isSelected =
        b.pendingSkillId === skill.id || (!b.pendingSkillId && currentPlan?.skillId === skill.id);

      btn.className = `skill-btn ${isSelected ? 'active' : ''}`;
      btn.disabled = !usable;

      const limitText = actor.confused
        ? '混乱禁用'
        : actor.mountedOnId && skill.id === 'evade'
          ? '骑乘禁用'
          : limit === Infinity
            ? '无上限'
            : `本回合 ${Math.max(0, limit - used)}/${limit}`;

      btn.innerHTML = `
        <div class="skill-head">
          <span><span class="skill-key">${idx + 1}</span>${skill.name}</span>
          <span class="skill-meta">⚡${skill.apCost} · ${limitText}</span>
        </div>
        <div class="skill-desc">${skill.shortDesc(actor)}</div>
      `;
      btn.addEventListener('click', () => selectSkillForActor(skill.id));
      deck.appendChild(btn);
    });
  }

  // =========================================================
  // 12. 退出战局、键盘快捷键与事件绑定
  // =========================================================
  function resetToDraftImmediate() {
    cancelAllPendingWaiters();
    if (state.battle) {
      state.battle.cancelled = true;
    }
    state.screen = 'draft';
    state.battle = null;
    $('blueUnits').innerHTML = '';
    $('redUnits').innerHTML = '';
    $('battleStage').classList.add('hidden');
    $('timelineBar').classList.add('hidden');
    $('seedPill').classList.add('hidden');
    $('victoryModal').classList.add('hidden');
    $('pvpCurtain').classList.add('hidden');
    $('mountModal').classList.add('hidden');
    $('markModal').classList.add('hidden');
    $('devourModal').classList.add('hidden');
    $('revealCallout').classList.add('hidden');
    $('draftPanel').classList.remove('hidden');
    $('phaseStage').textContent = '阵容编排';
    renderDraft();
  }

  async function requestBackToDraft() {
    if (state.screen === 'battle' && state.battle && state.battle.stage !== 'finished') {
      const ok = await showConfirmModal(
        '确认放弃当前对局？',
        '当前战斗仍在进行中，返回选人界面将中止本局并清空当前进度。'
      );
      if (!ok) return;
    }
    resetToDraftImmediate();
  }

  function syncSettingsFormFromState() {
    $('optRounding').value = state.settings.rounding;
    $('optTieBreaker').value = state.settings.tieBreaker;
    $('optTauntLimit').value = String(state.settings.tauntLimit);
    $('optTrainingScope').value = state.settings.trainingScope;
    $('optMountOrder').value = state.settings.mountOrder;
    $('optMaxCost').value = String(state.settings.maxCost);
  }

  function handleGlobalKeydown(e) {
    const openClosableModal = ['settingsModal', 'guideModal'].find(
      (id) => !$(id).classList.contains('hidden')
    );
    if (e.key === 'Escape') {
      if (!$('confirmModal').classList.contains('hidden')) {
        $('btnConfirmCancel').click();
        return;
      }
      if (openClosableModal) {
        $(openClosableModal).classList.add('hidden');
        return;
      }
      if (state.battle && state.battle.pendingSkillId) {
        state.battle.pendingSkillId = null;
        state.battle.pendingTargets = [];
        renderBattle();
        return;
      }
    }

    const anyModalOpen = [
      'settingsModal',
      'guideModal',
      'confirmModal',
      'mountModal',
      'markModal',
      'devourModal',
      'pvpCurtain',
      'victoryModal'
    ].some((id) => !$(id).classList.contains('hidden'));
    if (anyModalOpen) return;

    if (e.key === 'Enter' && stepResolveFn) {
      e.preventDefault();
      stepResolveFn();
      return;
    }

    const side = getCurrentPlanningSide();
    if (state.screen !== 'battle' || !side || !state.battle) return;

    const tag = (e.target && e.target.tagName) || '';
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;

    if (['1', '2', '3'].includes(e.key)) {
      const actor = getUnitById(state.battle.selectedActorId);
      if (!actor || actor.confused) return;
      const skills = UNIT_TEMPLATES[actor.templateKey].skills;
      const skill = skills[Number(e.key) - 1];
      if (skill && canUseSkill(actor, skill)) {
        e.preventDefault();
        selectSkillForActor(skill.id);
      }
      return;
    }

    if (e.key === 'Tab') {
      const actors = getRequiredPlanActors(side);
      if (actors.length <= 1) return;
      e.preventDefault();
      const idx = actors.findIndex((a) => a.id === state.battle.selectedActorId);
      const next = actors[(idx + 1) % actors.length];
      state.battle.selectedActorId = next.id;
      state.battle.selectedCardId = next.mountedOnId ? next.mountedOnId : next.id;
      state.battle.pendingSkillId = null;
      state.battle.pendingTargets = [];
      renderBattle();
      return;
    }

    if (e.key === 'Enter' && !state.battle.pendingSkillId && !$('btnCommitPhase').disabled) {
      e.preventDefault();
      void handleCommitSide().catch(console.error);
    }
  }

  function bindEvents() {
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.mode = btn.dataset.mode;
        if (state.mode === 'pvp' && $('chkPvpBlindDraft').checked) {
          state.draftMask = { blue: false, red: true };
        } else {
          state.draftMask = { blue: false, red: false };
        }
        renderDraft();
      });
    });

    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.diff;
        if (!AI_DIFFICULTIES[diff]) return;
        state.aiDifficulty = diff;
        savePersistedAiDifficulty(diff);
        renderDraft();
      });
    });

    $('chkPvpBlindDraft').addEventListener('change', () => {
      if ($('chkPvpBlindDraft').checked) {
        state.draftMask = { blue: false, red: true };
      } else {
        state.draftMask = { blue: false, red: false };
      }
      renderDraft();
    });

    $('btnToggleBlueMask').addEventListener('click', () => {
      state.draftMask.blue = !state.draftMask.blue;
      renderDraft();
    });
    $('btnToggleRedMask').addEventListener('click', () => {
      state.draftMask.red = !state.draftMask.red;
      renderDraft();
    });

    $('btnRandomBlue').addEventListener('click', () => randomizeDraftSide('blue'));
    $('btnRandomRed').addEventListener('click', () => randomizeDraftSide('red'));

    document.querySelectorAll('.chip-btn[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = PRESETS[btn.dataset.preset];
        if (!p) return;
        const neededCost = Math.max(
          p.blue.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0),
          p.red.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0)
        );
        if (neededCost > state.settings.maxCost) {
          const validTiers = [12, 16, 18, 24];
          state.settings.maxCost = validTiers.find((v) => v >= neededCost) || 24;
          savePersistedSettings(state.settings);
          $('optMaxCost').value = String(state.settings.maxCost);
        }
        state.draft.blue = [...p.blue];
        state.draft.red = [...p.red];
        renderDraft();
      });
    });

    $('btnStartBattle').addEventListener('click', () => {
      void startBattle().catch(console.error);
    });
    $('btnRepeatLast').addEventListener('click', repeatLastPhasePlans);
    $('btnUndoPlan').addEventListener('click', undoLastPlan);
    $('btnAutoFill').addEventListener('click', autoFillBasicAttacks);
    $('btnClearPlans').addEventListener('click', clearCurrentSidePlans);
    $('btnCommitPhase').addEventListener('click', () => {
      void handleCommitSide().catch(console.error);
    });

    $('btnRestartDraft').addEventListener('click', () => {
      void requestBackToDraft().catch(console.error);
    });
    $('btnBackToDraft').addEventListener('click', resetToDraftImmediate);
    $('btnRematch').addEventListener('click', () => {
      void startBattle().catch(console.error);
    });

    $('btnToggleLogCollapse').addEventListener('click', () => {
      const panel = $('logPanel');
      const collapsed = panel.classList.toggle('collapsed');
      $('btnToggleLogCollapse').textContent = collapsed ? '展开' : '折叠';
    });

    $('btnToggleSettings').addEventListener('click', () => {
      syncSettingsFormFromState();
      $('settingsSnapshotNotice').classList.toggle('hidden', state.screen !== 'battle');
      $('settingsModal').classList.remove('hidden');
    });
    $('btnToggleGuide').addEventListener('click', () => $('guideModal').classList.remove('hidden'));

    $('btnResetSettings').addEventListener('click', () => {
      state.settings = { ...DEFAULT_SETTINGS };
      savePersistedSettings(state.settings);
      syncSettingsFormFromState();
      if (state.screen === 'draft') renderDraft();
      addLog('↺ 已将自定义规则恢复为默认配置（下一局生效）。', 'system');
    });

    $('btnSaveSettings').addEventListener('click', () => {
      state.settings.rounding = $('optRounding').value;
      state.settings.tieBreaker = $('optTieBreaker').value;
      state.settings.tauntLimit = Number($('optTauntLimit').value);
      state.settings.trainingScope = $('optTrainingScope').value;
      state.settings.mountOrder = $('optMountOrder').value;
      state.settings.maxCost = Number($('optMaxCost').value);
      savePersistedSettings(state.settings);

      if (state.screen === 'draft') {
        renderDraft();
        addLog('⚙ 已保存自定义规则配置。', 'system');
      } else {
        addLog('⚙ 已保存自定义规则（当前对局保持原快照一致，新配置将于下一局生效）。', 'system');
      }
      $('settingsModal').classList.add('hidden');
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $(btn.dataset.close).classList.add('hidden');
      });
    });

    ['settingsModal', 'guideModal'].forEach((modalId) => {
      $(modalId).addEventListener('click', (e) => {
        if (e.target === $(modalId)) {
          $(modalId).classList.add('hidden');
        }
      });
    });

    $('btnClearLog').addEventListener('click', () => {
      $('logList').innerHTML = '';
      updateLogCount();
    });
    $('btnCopyLog').addEventListener('click', () => {
      void copyLogsToClipboard();
    });

    document.addEventListener('keydown', handleGlobalKeydown);
  }

  bindEvents();
  renderDraft();
})();
