(() => {
  'use strict';

  // =========================================================
  // 1. 常量与全 10 角色 + 2 场外法术模板定义（V1.0）
  // =========================================================
  const SETTINGS_STORAGE_KEY = 'ai_isekai_settings_v2';
  const AI_DIFF_STORAGE_KEY = 'ai_isekai_diff_v1';
  const MAX_LOG_ITEMS = 300;

  // P0-01 终局防僵局保障参数
  const STAGNANT_WARN_THRESHOLD = 3;
  const STAGNANT_FATIGUE_THRESHOLD = 4;
  const FATIGUE_START_ROUND = 10;
  const MAX_ROUNDS = 20;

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
      desc: '精算协同：倾向同阵营伤害分配减少溢出、低伤先破防、优先先制嘲讽护核与诅咒集火。'
    },
    master: {
      key: 'master',
      label: '👑 大师',
      short: '大师',
      desc: '读牌博弈：在精算协同上叠加历史习惯记忆与已交技能追踪，优先把握必杀并反制骑士孤勇与小闪电（严格遵守暗牌规则）。'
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

  const OFF_FIELD_SPELLS = Object.freeze({
    holy_talisman: {
      key: 'holy_talisman',
      name: '神圣护符',
      factionTag: '人类法术',
      factionKey: 'human',
      avatar: '🧿',
      cost: 1,
      spd: 7,
      desc: '生效起至本回合末，阻止敌方对目标（含骑乘整体）施加任何新负面效果；不清除已有负面、不挡伤害。'
    },
    invisibility_spell: {
      key: 'invisibility_spell',
      name: '隐形法术',
      factionTag: '哥布林法术',
      factionKey: 'goblin',
      avatar: '🌫️',
      cost: 2,
      spd: 5,
      desc: '目标（含骑乘整体）永久隐形无法被主动选中，直至成为己方最后一个存活单位时立即解除。'
    }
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
      passiveDesc: () =>
        getActiveSettings().trainingScope === 'human_all'
          ? '每战斗一回合结束，己方全体人类基础攻击 +1'
          : '每战斗一回合结束，剑士自身基础攻击 +1',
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
      passiveDesc: () => '受到的所有单次伤害固定 -1（优先级高于护盾与生命）',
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
      passiveDesc: () => '使用技能时 1/3 不耗攻速、1/3 正常、1/3 失效（消耗技能次数但不消耗攻速）',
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
      passiveDesc: () => '己方仅剩骑士 1 人时固有攻/攻速/移速各 +1，且任意攻击命中回血 2（满血 100% 溢出为护盾）',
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

    flagbearer: {
      key: 'flagbearer',
      name: '旗手',
      factionTag: '人类阵营',
      factionKey: 'human',
      roleTag: '光环提速指挥',
      cost: 4,
      avatar: '🚩',
      maxHp: 20,
      atk: 3,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '鼓舞',
      passiveDesc: () => '存活期间除自身外全体己方移速 +1；阵亡后保留至当前轮结束，下轮起失效',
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
          id: 'rally_all',
          name: '助阵 · 全体',
          isSkill: true,
          usageGroup: 'rally',
          apCost: 1,
          limitPerRound: 1,
          targetType: 'self',
          shortDesc: () => '下一轮己方全体存活成员攻速 +1（与「助阵·单体」每回合共用 1 次）'
        },
        {
          id: 'rally_single',
          name: '助阵 · 单体',
          isSkill: true,
          usageGroup: 'rally',
          apCost: 1,
          limitPerRound: 1,
          targetType: 'ally_single',
          shortDesc: () => '指定一名己方单位（含骑乘整体）本回合、下回合、下下回合各攻速 +1（旗手阵亡仍保留）'
        },
        {
          id: 'command',
          name: '二技能 · 指挥',
          isSkill: true,
          apCost: 1,
          limitPerRound: 1,
          targetType: 'ally_other_command',
          shortDesc: () => '令自身外一名有余攻速的己方在旗手顺位立即额外行动 1 次（目标另付 1 攻速；选骑乘则全体成员分别行动）'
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
      passiveDesc: () => '本回合只要让敌方生命减少，下回合初目标生命上限 -2、自身 +2（多只可叠加）',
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
          shortDesc: () => '下一次受击闪避值变为 2（可闪避普通攻击，骑乘中不可用）'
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
          shortDesc: (u) => `造成 ${fmtNum(u.atk * 2)} (200% 攻击) 伤害，命中值 2（可击穿躲闪）`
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
      passiveDesc: () => '开局公开标记 1 名敌方角色，其阵亡后下一回合初为我方召唤 1 名「哥布林」',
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
            `造成 ${fmtNum(u.atk * 2)} (200% 攻击) 伤害；本回合内目标后续每次受命中攻击生命上限 -1（单次最多 -4，多层可叠加）`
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
      passiveDesc: () => '第一回合可选 1 名哥布林或哥布林萨满合体（骑手攻速降为 2，伤害/负面全由座狼承担）',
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

    jungle_boar: {
      key: 'jungle_boar',
      name: '丛林野猪',
      factionTag: '哥布林阵营',
      factionKey: 'goblin',
      roleTag: '双骑重坦奶猪',
      cost: 4,
      avatar: '🐗',
      maxHp: 50,
      atk: 3,
      maxAp: 3,
      spd: 4,
      dodge: 0,
      passiveName: '坚韧 & 骑乘',
      passiveDesc: () => '受击固定 -1；第一回合可选至多 2 名非坐骑队友骑乘合体（骑手攻速降为 2 且禁躲闪，野猪承担伤害与负面）',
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
          id: 'roast_pork_light',
          name: '炒猪排 · 方式一',
          isSkill: true,
          usageGroup: 'roast_pork',
          apCost: 1,
          limitPerRound: 1,
          targetType: 'ally_other',
          selfCostRatio: 0.1,
          healRatio: 0.2,
          shortDesc: (u) =>
            `自损 ${fmtNum(calcScaledDamage(u.maxHp, 0.1))} 当前生命(10%上限)，为队友回复 ${fmtNum(calcScaledDamage(u.maxHp, 0.2))}(20%上限，不可选自身，与方式二共用 1 次)`
        },
        {
          id: 'roast_pork_heavy',
          name: '炒猪排 · 方式二',
          isSkill: true,
          usageGroup: 'roast_pork',
          apCost: 1,
          limitPerRound: 1,
          targetType: 'ally_other',
          selfCostRatio: 0.2,
          healRatio: 0.5,
          shortDesc: (u) =>
            `自损 ${fmtNum(calcScaledDamage(u.maxHp, 0.2))} 当前生命(20%上限)，为队友回复 ${fmtNum(calcScaledDamage(u.maxHp, 0.5))}(50%上限，不可选自身，与方式一共用 1 次)`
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
      passiveDesc: () => '回合末可吞食 1 名本回合阵亡的任意阵营角色，获其 50% 生命上限（单次最多 +10）',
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

  // M1：当核心模板模块 core/templates.js 已加载时，同步唯一权威基础数值（保持 V1.0 原数值）
  if (typeof globalThis !== 'undefined' && globalThis.GameTemplates) {
    const coreTpls = globalThis.GameTemplates.UNIT_TEMPLATES;
    Object.keys(coreTpls).forEach((k) => {
      if (UNIT_TEMPLATES[k]) {
        const src = coreTpls[k];
        UNIT_TEMPLATES[k].cost = src.cost;
        UNIT_TEMPLATES[k].maxHp = src.maxHp;
        UNIT_TEMPLATES[k].atk = src.atk;
        UNIT_TEMPLATES[k].maxAp = src.maxAp;
        UNIT_TEMPLATES[k].spd = src.spd;
        UNIT_TEMPLATES[k].dodge = src.dodge;
      }
    });
    const coreSpells = globalThis.GameTemplates.SPELLS;
    Object.keys(coreSpells).forEach((sk) => {
      if (OFF_FIELD_SPELLS[sk]) {
        Object.assign(OFF_FIELD_SPELLS[sk], {
          cost: coreSpells[sk].cost,
          spd: coreSpells[sk].spd
        });
      }
    });
  }

  const PRESETS = {
    v1_showcase: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice', 'flagbearer'],
      red: ['jungle_boar', 'goblin_shaman', 'goblin', 'wolf'],
      blueSpells: ['holy_talisman'],
      redSpells: ['invisibility_spell']
    },
    all_stars: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice', 'knight'],
      red: ['goblin', 'goblin_shaman', 'wolf', 'ogre'],
      blueSpells: [],
      redSpells: []
    },
    knight_trial: {
      blue: ['knight', 'shieldbearer'],
      red: ['goblin', 'wolf', 'goblin_shaman'],
      blueSpells: [],
      redSpells: []
    },
    shaman_wolf: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice'],
      red: ['wolf', 'goblin_shaman', 'goblin'],
      blueSpells: [],
      redSpells: []
    },
    classic: {
      blue: ['swordsman', 'shieldbearer'],
      red: ['swordsman', 'shieldbearer'],
      blueSpells: [],
      redSpells: []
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
        maxCost: [12, 16, 18, 20, 24].includes(Number(parsed.maxCost)) ? Number(parsed.maxCost) : DEFAULT_SETTINGS.maxCost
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
    pvpDraftStep: 'blue', // PvP 分阶段隔离盲选：'blue' | 'red'
    settings: loadPersistedSettings(),
    draft: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice', 'flagbearer'],
      red: ['jungle_boar', 'goblin_shaman', 'goblin', 'wolf']
    },
    draftSpells: {
      blue: ['holy_talisman'],
      red: ['invisibility_spell']
    },
    activeScenario: null,
    savedMaxCostBeforeScenario: null,
    pendingSeedOverride: null,
    lastMatchSummary: null,
    battle: null
  };

  let battleTokenCounter = 0;
  let isStartingBattle = false;
  let activeModalCancelers = [];
  let stepResolveFn = null;
  let lastFocusedBeforeModal = null;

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
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // P1-03：阅读等待时长由播放倍速控制（1×/2×/4×/瞬时），与系统减弱动效解耦
  function getAnimDelay(baseMs) {
    if (state.battle && state.battle.skipCurrentPhaseAnim) return 0;
    const speedVal = Number($('selPlaySpeed')?.value ?? 1);
    if (speedVal === 0) return 0;
    if (speedVal === 4) return Math.round(baseMs * 0.22);
    if (speedVal === 2) return Math.round(baseMs * 0.5);
    return baseMs;
  }

  function waitResolutionStep(baseMs, token, stepText = '') {
    if (!isBattleValid(token)) return Promise.resolve();
    if (state.battle.skipCurrentPhaseAnim) return Promise.resolve();

    if ($('chkStepMode').checked) {
      return new Promise((resolve) => {
        const nextBtn = $('btnNextStep');
        nextBtn.classList.remove('hidden');
        $('playbackStatus').textContent = stepText
          ? `⏸ ${stepText} · 等待点击「下一步」或按 Enter`
          : '⏸ 已暂停 · 等待点击「下一步」或按 Enter';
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

  function getSkillUsageKey(skill) {
    return skill.usageGroup || skill.id;
  }

  function getSkillLimit(skill) {
    if (skill.id === 'taunt' || skill.id === 'charge') return getActiveSettings().tauntLimit;
    return skill.limitPerRound;
  }

  function hasTenacity(unit) {
    return Boolean(unit && (unit.templateKey === 'shieldbearer' || unit.templateKey === 'jungle_boar'));
  }

  function isMountTemplate(templateKey) {
    return templateKey === 'wolf' || templateKey === 'jungle_boar';
  }

  function getMountMaxRiders(templateKey) {
    if (templateKey === 'wolf') return 1;
    if (templateKey === 'jungle_boar') return 2;
    return 0;
  }

  function getAliveRiders(unit) {
    if (!unit || !unit.riderIds || unit.riderIds.length === 0) return [];
    return unit.riderIds.map(getUnitById).filter((r) => r && r.alive);
  }

  function getComboMembers(cardUnit) {
    if (!cardUnit || !cardUnit.alive) return [];
    return [cardUnit, ...getAliveRiders(cardUnit)];
  }

  function getHostCardUnit(unit) {
    if (!unit) return null;
    return unit.mountedOnId ? getUnitById(unit.mountedOnId) : unit;
  }

  function isUnitStealthed(unit) {
    const host = getHostCardUnit(unit);
    return Boolean(host && host.alive && host.stealthed);
  }

  function isProtectedByHolyTalisman(unit) {
    const host = getHostCardUnit(unit);
    return Boolean(host && host.alive && host.holyProtectedThisRound);
  }

  function getVisibleAliveFieldUnits(side = null) {
    return getAliveFieldUnits(side).filter((u) => !isUnitStealthed(u));
  }

  function getInspireBonusForUnit(unit) {
    const b = state.battle;
    if (!b || !unit) return 0;
    const host = getHostCardUnit(unit);
    const ids = (b.phaseAliveFlagbearerIds && b.phaseAliveFlagbearerIds[unit.side]) || [];
    // 被动「鼓舞」：存活期间除自身外全体己方移速 +1，阵亡后保留至本轮结束
    return ids.filter((fid) => fid !== unit.id && (!host || fid !== host.id)).length;
  }

  function refreshPhaseInspireSnapshot() {
    const b = state.battle;
    if (!b) return;
    b.phaseAliveFlagbearerIds = {
      blue: getAliveUnits('blue').filter((u) => u.templateKey === 'flagbearer').map((u) => u.id),
      red: getAliveUnits('red').filter((u) => u.templateKey === 'flagbearer').map((u) => u.id)
    };
  }

  function refreshStealthStates() {
    const b = state.battle;
    if (!b) return;
    ['blue', 'red'].forEach((side) => {
      const aliveField = getAliveFieldUnits(side);
      if (aliveField.length === 1 && aliveField[0].stealthed) {
        const lastUnit = aliveField[0];
        lastUnit.stealthed = false;
        addLog(
          `👁️ ${lastUnit.name} 已成为${side === 'blue' ? '蓝方' : '红方'}场上最后一个单位，「隐形」立即解除！`,
          side
        );
        spawnFloatText(lastUnit.id, '👁️ 隐形解除!', 'magic');
      }
    });
  }

  function getUnitById(id) {
    if (!state.battle || !id) return null;
    if (state.battle.unitMap && state.battle.unitMap.has(id)) {
      return state.battle.unitMap.get(id);
    }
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
      getAliveRiders(u).forEach((rider) => {
        if (rider.ap > 0) actors.push(rider);
      });
    });
    return actors;
  }

  function getCommandEligibleMembers(targetCard) {
    // 规则：目标必须有足够攻速再次支付行动消耗（规划阶段自身常规行动需占 1 攻速，故需 ap >= 2）
    return getComboMembers(targetCard).filter((m) => m.alive && m.ap >= 2);
  }

  function getCommandEligibleAllies(flagbearer) {
    const ownCard = getHostCardUnit(flagbearer);
    return getAliveFieldUnits(flagbearer.side).filter(
      (ally) => ally.id !== flagbearer.id && (!ownCard || ally.id !== ownCard.id) && getCommandEligibleMembers(ally).length > 0
    );
  }

  function getEffectiveSpd(unit) {
    const inspire = getInspireBonusForUnit(unit);
    const base = Math.round(unit.spd * unit.spdMultThisRound) + unit.spdModThisRound + inspire;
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
    // V1.0 3.2 & 5.2：嘲讽不能迫使其他单位选中隐形的盾卫
    if (isUnitStealthed(taunter)) {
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

  function canUseSkill(unit, skill, opts = {}) {
    const minAp = opts.overrideMinAp ?? skill.apCost;
    if (!unit.alive || unit.ap < minAp) return false;
    if (unit.confused && !opts.ignoreConfused) return false;
    if (unit.mountedOnId && skill.id === 'evade') return false;
    const usageKey = getSkillUsageKey(skill);
    const used = unit.usedSkillsThisRound[usageKey] || 0;
    const limit = getSkillLimit(skill);
    if (limit < 99 && used >= limit) return false;

    // 丛林野猪「炒猪排」：当前生命不足自损量，或场上没有其他己方单位时不可用
    if (skill.id === 'roast_pork_light' || skill.id === 'roast_pork_heavy') {
      const selfCost = calcScaledDamage(unit.maxHp, skill.selfCostRatio);
      if (unit.hp < selfCost) return false;
      const otherAllies = getAliveFieldUnits(unit.side).filter((a) => a.id !== unit.id);
      if (otherAllies.length === 0) return false;
    }

    // 旗手「指挥」：需有自身外且有足够攻速再次支付消耗的己方单位
    if (skill.id === 'command') {
      if (opts.forbidNestedCommand) return false;
      if (getCommandEligibleAllies(unit).length === 0) return false;
    }

    return true;
  }

  function modifyMaxHp(unit, delta) {
    if (!unit.alive || delta === 0) return;
    if (delta > 0) {
      unit.maxHp = Math.round((unit.maxHp + delta) * 10) / 10;
      unit.hp = Math.round((unit.hp + delta) * 10) / 10;
    } else {
      const prevHp = unit.hp;
      unit.maxHp = Math.max(0, Math.round((unit.maxHp + delta) * 10) / 10);
      if (unit.hp > unit.maxHp) {
        unit.hp = unit.maxHp;
      }
      if (state.battle && unit.hp < prevHp) {
        state.battle.hpLostThisRound = true;
      }
    }
  }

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
  // 5. 选人界面逻辑（P0-02 预算强校验 + 场外法术购买 + P1-04 PvP 分阶段隔离盲选）
  // =========================================================
  function calcSideCost(side) {
    const unitCost = state.draft[side].reduce((sum, key) => sum + UNIT_TEMPLATES[key].cost, 0);
    const spellCost = (state.draftSpells[side] || []).reduce(
      (sum, key) => sum + (OFF_FIELD_SPELLS[key]?.cost || 0),
      0
    );
    return unitCost + spellCost;
  }

  function validateDraft(checkSides = ['blue', 'red']) {
    const maxCost = state.settings.maxCost;
    const blueCost = calcSideCost('blue');
    const redCost = calcSideCost('red');
    const blueOver = Math.max(0, blueCost - maxCost);
    const redOver = Math.max(0, redCost - maxCost);
    const emptyBlue = state.draft.blue.length === 0;
    const emptyRed = state.draft.red.length === 0;

    let valid = true;
    const issues = [];
    if (checkSides.includes('blue')) {
      if (emptyBlue) { valid = false; issues.push('蓝方至少需要 1 名角色'); }
      if (blueOver > 0) { valid = false; issues.push(`蓝方超出 ${blueOver} 费`); }
    }
    if (checkSides.includes('red')) {
      if (emptyRed) { valid = false; issues.push('红方至少需要 1 名角色'); }
      if (redOver > 0) { valid = false; issues.push(`红方超出 ${redOver} 费`); }
    }

    return { valid, blueCost, redCost, blueOver, redOver, emptyBlue, emptyRed, issues };
  }

  function autoTrimDraftToBudget() {
    const maxCost = state.settings.maxCost;
    ['blue', 'red'].forEach((side) => {
      while (calcSideCost(side) > maxCost && (state.draftSpells[side]?.length || 0) > 0) {
        state.draftSpells[side].pop();
      }
      while (calcSideCost(side) > maxCost && state.draft[side].length > 0) {
        state.draft[side].pop();
      }
    });
    renderDraft();
  }

  function randomizeDraftSide(side) {
    const maxCost = state.settings.maxCost;
    const keys = Object.keys(UNIT_TEMPLATES);
    const picked = [];
    const pickedSpells = [];
    let remaining = maxCost;

    // 50% 概率顺带买 1 张场外法术增加策略变化
    if (remaining >= 6 && Math.random() < 0.55) {
      const spellKeys = Object.keys(OFF_FIELD_SPELLS);
      const spKey = spellKeys[Math.floor(Math.random() * spellKeys.length)];
      if (OFF_FIELD_SPELLS[spKey].cost <= remaining - 3) {
        pickedSpells.push(spKey);
        remaining -= OFF_FIELD_SPELLS[spKey].cost;
      }
    }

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
    state.draftSpells[side] = pickedSpells;
    renderDraft();
  }

  function isPvpIsolatedDraft() {
    return state.mode === 'pvp' && $('chkPvpBlindDraft').checked;
  }

  function renderDraft() {
    const isPvp = state.mode === 'pvp';
    const isolated = isPvpIsolatedDraft();
    const diffInfo = AI_DIFFICULTIES[state.aiDifficulty] || AI_DIFFICULTIES.normal;

    // 编队阶段隐藏战斗专属顶部 pill
    document.querySelectorAll('.battle-only').forEach((el) => el.classList.add('hidden'));
    $('fatiguePill').classList.add('hidden');
    $('phaseStage').textContent = isolated
      ? state.pvpDraftStep === 'blue'
        ? '蓝方隔离编队'
        : '红方隔离编队'
      : '阵容编排';

    $('aiDifficultyBar').classList.toggle('hidden', isPvp);
    $('aiDiffDesc').textContent = diffInfo.desc;
    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === state.aiDifficulty);
    });

    $('pvpBlindDraftWrap').classList.toggle('hidden', !isPvp);
    $('pvpDraftStageBar').classList.toggle('hidden', !isolated);

    // PvP 分阶段隔离盲选：严格只显示当前操作方，零信息泄露
    const draftGrid = $('draftGrid');
    const blueCol = $('draftSideBlue');
    const redCol = $('draftSideRed');
    if (isolated) {
      draftGrid.classList.add('single-side');
      const isBlueStep = state.pvpDraftStep === 'blue';
      blueCol.classList.toggle('hidden', !isBlueStep);
      redCol.classList.toggle('hidden', isBlueStep);
      $('pvpDraftStageBar').classList.toggle('red-stage', !isBlueStep);
      $('pvpDraftStageText').textContent = isBlueStep
        ? '🔵 第 1 步：蓝方独立盲选（红方界面已隐藏，请红方暂时回避）'
        : '🔴 第 2 步：红方独立盲选（蓝方已锁定且完全隐藏，确认后双方同步揭晓开战）';
      $('btnPvpBackBlue').classList.toggle('hidden', isBlueStep);
    } else {
      draftGrid.classList.remove('single-side');
      blueCol.classList.remove('hidden');
      redCol.classList.remove('hidden');
    }

    $('blueMaxCost').textContent = state.settings.maxCost;
    $('redMaxCost').textContent = state.settings.maxCost;
    $('redSideTitle').textContent = isPvp ? '红方阵营（玩家二）' : `敌方 AI 阵容 · ${diffInfo.label}`;
    $('redSelectedTitle').textContent = isPvp ? '当前出战阵容（点击移除）' : '当前对手阵容（点击移除）';
    $('btnRandomRed').textContent = isPvp ? '🎲 随机' : '🎲 随机对手';

    ['blue', 'red'].forEach((side) => {
      const cost = calcSideCost(side);
      const isOver = cost > state.settings.maxCost;
      $(`${side}Cost`).textContent = cost;
      $(`${side}CostPill`).classList.toggle('over-budget', isOver);

      // 渲染场外法术购买区（每张整场限购 1 张，与角色共用费用）
      const spellPoolEl = $(`${side}SpellPool`);
      if (spellPoolEl) {
        spellPoolEl.innerHTML = '';
        const ownedSpells = state.draftSpells[side] || [];
        Object.values(OFF_FIELD_SPELLS).forEach((sp) => {
          const isOwned = ownedSpells.includes(sp.key);
          const canAfford = isOwned || cost + sp.cost <= state.settings.maxCost;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `spell-card ${isOwned ? 'owned' : canAfford ? '' : 'unaffordable'}`;
          const spIcon = (typeof window !== 'undefined' && window.GameAssets?.renderPortraitHtml)
            ? window.GameAssets.renderPortraitHtml(sp.key, { size: 'sm', fallback: sp.avatar })
            : sp.avatar;
          btn.innerHTML = `
            <div class="spell-card-top">
              <span class="spell-card-head-wrap">${spIcon}<span>${sp.name}</span></span>
              <span>${isOwned ? '✓ 已购(点击退回)' : `${sp.cost} 费`}</span>
            </div>
            <div class="spell-card-meta">${sp.factionTag} · 💨 法术移速 ${sp.spd} · 整场 1 次</div>
            <div class="spell-card-desc">${sp.desc}</div>
          `;
          btn.addEventListener('click', () => {
            if (!state.draftSpells[side]) state.draftSpells[side] = [];
            const idx = state.draftSpells[side].indexOf(sp.key);
            if (idx >= 0) {
              state.draftSpells[side].splice(idx, 1);
            } else {
              if (calcSideCost(side) + sp.cost > state.settings.maxCost) {
                $('draftTip').textContent = `${side === 'blue' ? '蓝方' : '红方'}剩余费用不足以购买「${sp.name}」（需 ${sp.cost} 费）。`;
                return;
              }
              state.draftSpells[side].push(sp.key);
            }
            renderDraft();
          });
          spellPoolEl.appendChild(btn);
        });
      }

      const poolEl = $(`${side}Pool`);
      poolEl.innerHTML = '';

      const groups = [
        { key: 'human', label: '🏰 人类阵营（5 角色）' },
        { key: 'goblin', label: '🌲 哥布林阵营（5 角色）' }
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
            card.setAttribute('tabindex', canAfford ? '0' : '-1');
            card.setAttribute('aria-disabled', canAfford ? 'false' : 'true');

            const tplIcon = (typeof window !== 'undefined' && window.GameAssets?.renderPortraitHtml)
              ? window.GameAssets.renderPortraitHtml(tpl.key, { size: 'md', fallback: tpl.avatar, faction: tpl.factionKey })
              : tpl.avatar;
            card.innerHTML = `
              <div class="template-top">
                <div class="template-name template-name-wrap">
                  ${tplIcon}
                  <span>${tpl.name}</span>
                  <span class="template-tag ${tpl.factionKey === 'goblin' ? 'goblin' : ''}">${tpl.factionTag}</span>
                  <span class="template-role">${tpl.roleTag}</span>
                </div>
                <span class="template-cost">${canAfford ? `+ ${tpl.cost} 费` : `${tpl.cost} 费(余额不足)`}</span>
              </div>
              <div class="template-stats">
                <span>❤️ 生命 ${tpl.maxHp}</span>
                <span>⚔️ 攻击 ${tpl.atk}</span>
                <span>⚡ 攻速 ${tpl.maxAp}</span>
                <span>💨 移速 ${tpl.spd}</span>
              </div>
              <div class="template-skills">
                <div><strong>被动「${tpl.passiveName}」</strong>：${tpl.passiveDesc()}</div>
                <div><strong>技能</strong>：${tpl.skills.filter((s) => s.isSkill).map((s) => s.name).join(' / ')}</div>
              </div>
            `;

            const addUnit = () => {
              if (calcSideCost(side) + tpl.cost > state.settings.maxCost) {
                $('draftTip').textContent = `${side === 'blue' ? '蓝方' : '红方'}剩余费用不足（上限 ${state.settings.maxCost} 费），请先点击上方已选角色移除，或在「规则设置」提高费用上限。`;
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
      const ownedSpells = state.draftSpells[side] || [];

      if (state.draft[side].length === 0 && ownedSpells.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'empty-hint';
        empty.textContent = '尚未选择角色，点击下方角色卡加入阵容';
        selEl.appendChild(empty);
      } else {
        state.draft[side].forEach((key, idx) => {
          const tpl = UNIT_TEMPLATES[key];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'selected-chip';
          chip.innerHTML = `${tpl.avatar} ${tpl.name} #${idx + 1} (${tpl.cost}费) <span>✕</span>`;
          chip.addEventListener('click', () => {
            state.draft[side].splice(idx, 1);
            renderDraft();
          });
          selEl.appendChild(chip);
        });
        ownedSpells.forEach((spKey) => {
          const sp = OFF_FIELD_SPELLS[spKey];
          if (!sp) return;
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'selected-chip spell-chip';
          chip.innerHTML = `${sp.avatar} ${sp.name} (${sp.cost}费·速${sp.spd}) <span>✕</span>`;
          chip.addEventListener('click', () => {
            state.draftSpells[side] = state.draftSpells[side].filter((k) => k !== spKey);
            renderDraft();
          });
          selEl.appendChild(chip);
        });
      }
    });

    // 统一合法性校验（P0-02）
    const activeSides = isolated ? [state.pvpDraftStep] : ['blue', 'red'];
    const check = validateDraft(activeSides);
    const hasOverBudget = (activeSides.includes('blue') && check.blueOver > 0) || (activeSides.includes('red') && check.redOver > 0);

    $('btnAutoTrimDraft').classList.toggle('hidden', !hasOverBudget);
    $('btnStartBattle').disabled = !check.valid || isStartingBattle;

    if (isolated && state.pvpDraftStep === 'blue') {
      $('btnStartBattle').textContent = '🔒 锁定蓝方阵容 → 交由红方';
    } else if (isolated && state.pvpDraftStep === 'red') {
      $('btnStartBattle').textContent = '⚔ 锁定红方阵容并开战';
    } else {
      $('btnStartBattle').textContent = '⚔ 开启战斗';
    }

    const tipEl = $('draftTip');
    if (!check.valid) {
      tipEl.className = 'draft-tip error-tip';
      tipEl.textContent = `⚠️ 无法继续：${check.issues.join('，')}（当前上限 ${state.settings.maxCost} 费）。`;
    } else {
      tipEl.className = 'draft-tip';
      if (isolated && state.pvpDraftStep === 'blue') {
        tipEl.textContent = `蓝方已选 ${state.draft.blue.length} 人 (${check.blueCost}/${state.settings.maxCost} 费)，锁定后将通过幕布交接给红方编队。`;
      } else if (isolated && state.pvpDraftStep === 'red') {
        tipEl.textContent = `红方已选 ${state.draft.red.length} 人 (${check.redCost}/${state.settings.maxCost} 费)，锁定后双方阵容同步揭晓开战！`;
      } else {
        tipEl.textContent = `蓝方 ${state.draft.blue.length} 人 (${check.blueCost}费) vs 红方 ${state.draft.red.length} 人 (${check.redCost}费) · 模式：${isPvp ? '双人公开编队 PvP' : `人机 PvE（${diffInfo.label}）`}`;
      }
    }
  }

  async function handleStartOrNextDraftStep() {
    if (isPvpIsolatedDraft() && state.pvpDraftStep === 'blue') {
      const blueCheck = validateDraft(['blue']);
      if (!blueCheck.valid) {
        renderDraft();
        return;
      }
      // 弹出交接幕布，再切换到红方独立盲选
      await showDraftCurtain(
        '🔴',
        '蓝方已完成编队并锁定',
        '蓝方阵容已隐藏。请交由红方玩家进行独立编队（蓝方请回避），确认后双方同步揭晓！',
        '我是红方，开始编队'
      );
      state.pvpDraftStep = 'red';
      renderDraft();
      window.scrollTo?.({ top: 0 });
      return;
    }

    const fullCheck = validateDraft(['blue', 'red']);
    if (!fullCheck.valid) {
      renderDraft();
      return;
    }
    await startBattle();
  }

  function showDraftCurtain(icon, title, desc, btnText) {
    return new Promise((resolve) => {
      $('curtainIcon').textContent = icon;
      $('curtainTitle').textContent = title;
      $('curtainDesc').textContent = desc;
      $('btnCurtainContinue').textContent = btnText;
      const modal = $('pvpCurtain');
      $('btnCurtainContinue').onclick = () => {
        modal.classList.add('hidden');
        $('btnCurtainContinue').onclick = null;
        resolve();
      };
      openModalWithFocus(modal, $('btnCurtainContinue'));
    });
  }

  // =========================================================
  // 6. 模态焦点管理与战斗初始化
  // =========================================================
  function openModalWithFocus(modalEl, preferredFocusEl = null) {
    lastFocusedBeforeModal = document.activeElement;
    modalEl.classList.remove('hidden');
    const target = preferredFocusEl || modalEl.querySelector('button:not(:disabled), select, input');
    if (target && typeof target.focus === 'function') {
      target.focus();
    }
  }

  function closeModalRestoreFocus(modalEl) {
    modalEl.classList.add('hidden');
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      try { lastFocusedBeforeModal.focus(); } catch { /* ignore */ }
    }
    lastFocusedBeforeModal = null;
  }

  function createUnitInstance(templateKey, side, indexInSide, sameTypeCount, customSuffix = null) {
    const tpl = UNIT_TEMPLATES[templateKey];
    const sideLabel = side === 'blue' ? '蓝' : '红';
    const suffix = customSuffix !== null ? ` ${customSuffix}` : sameTypeCount > 1 ? ` ${indexInSide}` : '';
    return {
      id: `${side}_${templateKey}_${indexInSide}_${battleTokenCounter}_${Math.floor(Math.random() * 1e4)}`,
      orderIndex: 0,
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
      curses: [],
      confused: false,
      goblinMarkList: [],
      trainingStacks: 0,
      devourStacks: 0,
      aggressionStacks: 0,
      rallySingleBuffs: [], // 旗手单体助阵跨回合剩余次数 [{ remainingRounds: 2 }]
      holyProtectedThisRound: false, // 神圣护符本回合免疫新负面
      stealthed: false, // 隐形法术永久隐形（剩最后一个单位时解除）
      riderIds: [], // 通用坐骑骑手列表（座狼至多1名，丛林野猪至多2名）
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
        closeModalRestoreFocus(modal);
        $('btnConfirmOk').onclick = null;
        $('btnConfirmCancel').onclick = null;
        $('btnConfirmClose').onclick = null;
        resolve(val);
      };
      $('btnConfirmOk').onclick = () => finish(true);
      $('btnConfirmCancel').onclick = () => finish(false);
      $('btnConfirmClose').onclick = () => finish(false);
      openModalWithFocus(modal, $('btnConfirmOk'));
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
        closeModalRestoreFocus(modal);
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
      openModalWithFocus(modal, $('btnCurtainContinue'));
    });
  }

  async function startBattle(opts = null) {
    // P0-02：开战入口强制再次校验费用与合法性，杜绝任何绕过
    const check = validateDraft(['blue', 'red']);
    if (!check.valid) {
      renderDraft();
      return;
    }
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
      const explicitSeed = opts && opts.seed !== undefined && opts.seed !== null
        ? opts.seed
        : (state.pendingSeedOverride !== null && state.pendingSeedOverride !== undefined ? state.pendingSeedOverride : null);
      const seed = explicitSeed !== null
        ? {
            num: Number(explicitSeed) >>> 0,
            label: (Number(explicitSeed) >>> 0).toString(16).toUpperCase().padStart(6, '0')
          }
        : generateSeed();
      const settingsSnapshot = { ...state.settings };
      const diffSnapshot = state.aiDifficulty;
      const diffInfo = AI_DIFFICULTIES[diffSnapshot] || AI_DIFFICULTIES.normal;

      const units = [];
      const unitMap = new Map();
      let seq = 0;
      ['blue', 'red'].forEach((side) => {
        const counts = {};
        state.draft[side].forEach((k) => {
          counts[k] = (counts[k] || 0) + 1;
        });
        const seen = {};
        state.draft[side].forEach((k) => {
          seen[k] = (seen[k] || 0) + 1;
          const u = createUnitInstance(k, side, seen[k], counts[k]);
          u.orderIndex = seq++;
          units.push(u);
          unitMap.set(u.id, u);
        });
      });

      state.screen = 'battle';
      state.battle = {
        token,
        matchId: `arena_${token}_${seed.label}`,
        scenario: state.activeScenario ? { ...state.activeScenario } : null,
        recordedResult: false,
        keyMoment: null,
        tauntKnightRedirected: false,
        commandKnightTriggered: false,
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
        unitMap,
        round: 1,
        phase: 1,
        totalPhaseCount: 0, // P1-05：整场累计轮次，用于严格交替先手
        hpLostThisRound: false,
        stagnantRounds: 0,
        fatigueLevel: 0,
        tieFirstSide: 'blue',
        stage: 'setup_mount',
        phaseAliveFlagbearerIds: { blue: [], red: [] }, // 旗手「鼓舞」本轮快照（阵亡后保留至本轮结束）
        nextPhaseRallyAllCount: { blue: 0, red: 0 }, // 旗手「全体助阵」下一轮全体攻速 +1
        spells: {
          blue: { owned: [...(state.draftSpells.blue || [])], used: {} },
          red: { owned: [...(state.draftSpells.red || [])], used: {} }
        },
        spellPlans: { blue: {}, red: {} }, // 本轮已暗选的场外法术 { [spellKey]: { spellKey, side, targetId } }
        pendingSpellKey: null,
        resolvedQueue: [], // P0-03 & P1-02：开牌冻结后的真实执行行动队列
        skipCurrentPhaseAnim: false,
        actingUnitId: null,
        actingTargetIds: [],
        actingTargetKind: null,
        selectedCardId: null,
        selectedActorId: null,
        pendingSkillId: null,
        pendingTargets: [],
        plans: { blue: {}, red: {} },
        planUndoStack: [], // P1-01：保存修改前的旧指令快照
        lastPhasePlans: { blue: {}, red: {} },
        pendingLightnings: [],
        pendingSummons: [],
        aggressionRecords: [],
        fallenThisRound: [],
        summonCounter: 0,
        totalActionsResolved: 0,
        winner: null
      };

      $('blueUnits').innerHTML = '';
      $('redUnits').innerHTML = '';

      document.querySelectorAll('.battle-only').forEach((el) => el.classList.remove('hidden'));
      $('fatiguePill').classList.add('hidden');
      $('draftPanel').classList.add('hidden');
      $('battleStage').classList.remove('hidden');
      $('timelineBar').classList.remove('hidden');
      $('seedValue').textContent = seed.label;
      $('victoryModal').classList.add('hidden');
      $('redFactionTitle').textContent = state.mode === 'pve' ? `红方阵营 (AI · ${diffInfo.short})` : '红方阵营 (玩家二)';
      $('logList').innerHTML = '';
      updateLogCount();

      // P1-09：进入战斗主动滚回顶部，避免保留编队底部滚动位置
      window.scrollTo?.({ top: 0 });

      addLog(
        `⚔ 战斗开始！模式：${state.mode === 'pve' ? `人机 PvE（难度：${diffInfo.label}）` : '双人暗牌 PvP'}｜随机种子 #${seed.label}（取整：${roundingLabel()}）`,
        'system'
      );
      if (typeof window !== 'undefined' && window.DemoAudio) {
        window.DemoAudio.syncArenaTheme?.(state.battle);
        window.DemoAudio.playSfx?.('lock');
        window.DemoShell?.updateAudioUi?.();
      }

      refreshPhaseInspireSnapshot();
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
      $('btnStartBattle').disabled = !validateDraft(
        isPvpIsolatedDraft() ? [state.pvpDraftStep] : ['blue', 'red']
      ).valid;
    }
  }

  function applyMount(mountUnit, rider) {
    if (!mountUnit.riderIds.includes(rider.id)) {
      mountUnit.riderIds.push(rider.id);
    }
    rider.mountedOnId = mountUnit.id;
    rider.maxAp = 2;
    rider.ap = Math.min(rider.ap, 2);
    const forbidNote = rider.templateKey === 'goblin' ? '且禁「躲闪」' : '';
    const comboLabel = mountUnit.templateKey === 'jungle_boar' ? '野猪战车' : '狼骑兵';
    addLog(
      `${mountUnit.avatar} ${mountUnit.name} 触发被动「骑乘」，与 ${rider.name} 合体为${comboLabel}！`,
      mountUnit.side,
      `移速取${mountUnit.shortName}(${mountUnit.spd})｜骑手攻速降为 2 ${forbidNote}｜坐骑承担所有伤害与负面效果`
    );
  }

  function dismountRiders(mountUnit) {
    if (!mountUnit.riderIds || mountUnit.riderIds.length === 0) return;
    const ids = [...mountUnit.riderIds];
    mountUnit.riderIds = [];
    ids.forEach((rid) => {
      const rider = getUnitById(rid);
      if (rider && rider.alive) {
        rider.mountedOnId = null;
        rider.maxAp = rider.baseMaxAp;
        addLog(
          `${rider.avatar} ${mountUnit.name} 倒下，骑手 ${rider.name} 翻身下马作为独立单位继续参战！（攻速上限恢复至 ${rider.maxAp}，本轮已锁定行动仍会正常执行）`,
          rider.side
        );
      }
    });
  }

  function getEligibleRidersForMount(mountUnit) {
    const allFree = getAliveFieldUnits(mountUnit.side).filter(
      (u) => u.id !== mountUnit.id && !u.mountedOnId && (!u.riderIds || u.riderIds.length === 0)
    );
    if (mountUnit.templateKey === 'wolf') {
      return allFree.filter((u) => u.templateKey === 'goblin' || u.templateKey === 'goblin_shaman');
    }
    if (mountUnit.templateKey === 'jungle_boar') {
      // V1.0 丛林野猪：至多 2 名非坐骑队友（原文未限角色类型）
      return allFree.filter((u) => !isMountTemplate(u.templateKey));
    }
    return [];
  }

  async function handleFirstRoundSetups(token) {
    let lastHumanSide = null;

    for (const side of ['blue', 'red']) {
      if (!isBattleValid(token)) return lastHumanSide;
      const mounts = getAliveFieldUnits(side).filter(
        (u) => isMountTemplate(u.templateKey) && u.riderIds.length < getMountMaxRiders(u.templateKey)
      );
      if (mounts.length === 0) continue;

      const isAiSide = state.mode === 'pve' && side === 'red';
      if (!isAiSide && state.mode === 'pvp' && lastHumanSide && lastHumanSide !== side) {
        const ok = await waitPvpCurtain(
          '🐺',
          '第一回合骑乘编组：请交由红方玩家',
          '蓝方已完成骑乘编组，请交由红方玩家决定坐骑骑乘方案。',
          '我是红方，开始选择',
          token
        );
        if (!ok || !isBattleValid(token)) return lastHumanSide;
      }

      for (const mountUnit of mounts) {
        if (!isBattleValid(token)) return lastHumanSide;
        const maxSlots = getMountMaxRiders(mountUnit.templateKey);
        const freeRiders = getEligibleRidersForMount(mountUnit);
        if (freeRiders.length === 0) continue;

        if (isAiSide) {
          const aiDiff = getActiveAiDifficulty();
          if (mountUnit.templateKey === 'jungle_boar') {
            // 丛林野猪 AI：优先把高价值脆皮队友（萨满/魔法学徒/旗手/哥布林）装上 50 血坚韧战车（至多 2 名）
            const priorityScore = (r) => {
              if (r.templateKey === 'goblin_shaman') return 100;
              if (r.templateKey === 'mage_apprentice') return 95;
              if (r.templateKey === 'flagbearer') return 90;
              if (r.templateKey === 'goblin') return 70;
              if (r.templateKey === 'swordsman') return 60;
              if (r.templateKey === 'knight') return 35; // 骑士偏慢则亏移速，优先级低
              return 25;
            };
            const sorted = [...freeRiders].sort((a, c) => priorityScore(c) - priorityScore(a));
            const chosen = aiDiff === 'easy'
              ? sorted.slice(0, Math.min(maxSlots, battleRand() < 0.6 ? 1 : 2))
              : sorted.filter((r) => priorityScore(r) >= 50 || sorted.length <= 2).slice(0, maxSlots);
            if (chosen.length > 0) {
              chosen.forEach((r) => applyMount(mountUnit, r));
            } else {
              addLog(`🐗 ${mountUnit.name} 选择本局独立作战（不挂载骑手）。`, side);
            }
          } else {
            // 座狼 AI
            if (aiDiff === 'easy') {
              if (battleRand() < 0.5) {
                const randRider = freeRiders[Math.floor(battleRand() * freeRiders.length)];
                applyMount(mountUnit, randRider);
              } else {
                addLog(`🐺 ${mountUnit.name} 选择本局独立作战（不骑乘）。`, side);
              }
            } else if (aiDiff === 'master') {
              const shaman = freeRiders.find((r) => r.templateKey === 'goblin_shaman');
              if (shaman) {
                applyMount(mountUnit, shaman);
              } else {
                const enemyBurst = getAliveFieldUnits('blue').some((e) =>
                  ['knight', 'ogre', 'swordsman', 'mage_apprentice'].includes(e.templateKey)
                );
                if (enemyBurst) applyMount(mountUnit, freeRiders[0]);
                else addLog(`🐺 ${mountUnit.name} 为保留哥布林 4 攻速机动性，选择独立作战！`, side);
              }
            } else {
              const preferred = freeRiders.find((r) => r.templateKey === 'goblin_shaman') || freeRiders[0];
              applyMount(mountUnit, preferred);
            }
          }
        } else {
          lastHumanSide = side;
          const pickedList = await promptMountChoice(mountUnit, freeRiders, maxSlots, token);
          if (!isBattleValid(token)) return lastHumanSide;
          if (pickedList && pickedList.length > 0) {
            pickedList.forEach((r) => applyMount(mountUnit, r));
          } else {
            addLog(`${mountUnit.avatar} ${mountUnit.name} 选择本局独立作战（不骑乘）。`, side);
          }
        }
        renderBattle();
      }
    }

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

  function promptMountChoice(mountUnit, riders, maxSlots, token) {
    if (!isBattleValid(token)) return Promise.resolve([]);
    return new Promise((resolve) => {
      const isMulti = maxSlots > 1;
      $('mountModalTitle').textContent = `${mountUnit.avatar} ${mountUnit.name} · 第一回合「骑乘」合体选择（至多 ${maxSlots} 名）`;
      $('mountModalDesc').textContent = isMulti
        ? `${mountUnit.name} 可选择至多 ${maxSlots} 名己方队友合体：整体移速取 ${mountUnit.shortName}(${mountUnit.spd})，各骑手攻速降为 2（禁用躲闪），每轮可各自独立选目标出手；所有伤害与负面效果由 ${mountUnit.shortName} 承担。`
        : `${mountUnit.name} 可在第一回合选择 1 名己方「哥布林」或「哥布林萨满」合体：整体移速取座狼(${mountUnit.spd})，骑手攻速降为 2（禁用躲闪），伤害与负面全由座狼承担。`;

      const banner = $('mountOwnerBanner');
      if (state.mode === 'pvp') {
        banner.className = `owner-banner ${mountUnit.side}`;
        banner.textContent = mountUnit.side === 'blue' ? '🔵 当前归属：蓝方玩家（玩家一）' : '🔴 当前归属：红方玩家（玩家二）';
      } else {
        banner.className = 'owner-banner hidden';
      }

      const list = $('mountChoiceList');
      list.innerHTML = '';
      const confirmBtn = $('btnConfirmMount');
      confirmBtn.classList.toggle('hidden', !isMulti);

      const selectedSet = new Set();

      const finish = (res) => {
        closeModalRestoreFocus($('mountModal'));
        $('btnSkipMount').onclick = null;
        confirmBtn.onclick = null;
        unregister();
        resolve(res);
      };
      const unregister = registerModalCanceler(() => {
        $('mountModal').classList.add('hidden');
        $('btnSkipMount').onclick = null;
        confirmBtn.onclick = null;
        resolve([]);
      });

      const updateConfirmText = () => {
        if (!isMulti) return;
        confirmBtn.disabled = selectedSet.size === 0;
        confirmBtn.textContent = `✓ 确认挂载 (${selectedSet.size}/${maxSlots})`;
      };
      updateConfirmText();

      riders.forEach((r) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        const extra = r.templateKey === 'goblin'
          ? '攻速降为2 / 禁躲闪 / 暗杀+侵略'
          : `攻速降为2 / 保留全部技能 / 由${mountUnit.shortName}抗伤`;
        btn.innerHTML = `
          <div>
            <strong>${r.avatar} 骑乘 ${r.name}</strong>
            <div class="choice-sub">合体协同出手：${mountUnit.shortName}(攻${mountUnit.atk}) + ${r.shortName}(攻${r.atk} · ${extra})</div>
          </div>
          <span class="choice-cta">${isMulti ? '点击勾选' : '选择合体 →'}</span>
        `;
        btn.addEventListener('click', () => {
          if (!isMulti) {
            finish([r]);
            return;
          }
          if (selectedSet.has(r.id)) {
            selectedSet.delete(r.id);
            btn.classList.remove('selected');
          } else if (selectedSet.size < maxSlots) {
            selectedSet.add(r.id);
            btn.classList.add('selected');
          }
          updateConfirmText();
        });
        list.appendChild(btn);
      });

      confirmBtn.onclick = () => finish(riders.filter((r) => selectedSet.has(r.id)));
      $('btnSkipMount').onclick = () => finish([]);
      openModalWithFocus($('mountModal'), list.querySelector('button'));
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
        closeModalRestoreFocus($('markModal'));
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
            <div class="choice-sub">❤️ 生命 ${fmtNum(e.hp)}/${fmtNum(e.maxHp)} · ⚔️ 攻击 ${fmtNum(e.atk)} · 💨 移速 ${getEffectiveSpd(e)}（敌方知晓被标记）</div>
          </div>
          <span class="choice-cta">选择标记 →</span>
        `;
        btn.addEventListener('click', () => finish(e));
        list.appendChild(btn);
      });

      openModalWithFocus($('markModal'), list.querySelector('button'));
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
        closeModalRestoreFocus($('devourModal'));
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
      openModalWithFocus($('devourModal'), list.querySelector('button'));
    });
  }

  function roundingLabel() {
    const r = getActiveSettings().rounding;
    if (r === 'ceil') return '向上取整';
    if (r === 'floor') return '向下取整';
    return '保留小数';
  }

  // P1-05：按整场累计轮次严格交替先手，消除跨回合连续同方先手
  function computeTieBreakerSide(totalPhaseCount) {
    const tb = getActiveSettings().tieBreaker;
    if (tb === 'blue') return 'blue';
    if (tb === 'random') return battleRand() < 0.5 ? 'blue' : 'red';
    return totalPhaseCount % 2 === 1 ? 'blue' : 'red';
  }

  function getSortedTurnOrder(fieldUnitsList) {
    const firstSide = state.battle.tieFirstSide;
    return [...fieldUnitsList].sort((a, b) => {
      const spdDiff = getEffectiveSpd(b) - getEffectiveSpd(a);
      if (spdDiff !== 0) return spdDiff;
      if (a.side !== b.side) return a.side === firstSide ? -1 : 1;
      return a.orderIndex - b.orderIndex;
    });
  }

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
    b.totalPhaseCount += 1;
    b.tieFirstSide = computeTieBreakerSide(b.totalPhaseCount);
    if (typeof window !== 'undefined' && window.DemoAudio) {
      window.DemoAudio.syncArenaTheme?.(b);
      window.DemoShell?.updateAudioUi?.();
    }
    refreshPhaseInspireSnapshot();
    b.plans = { blue: {}, red: {} };
    b.spellPlans = { blue: {}, red: {} };
    b.pendingSpellKey = null;
    b.planUndoStack = [];
    b.resolvedQueue = [];
    b.skipCurrentPhaseAnim = false;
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
      `━━ 第 ${b.round} 回合 · 第 ${b.phase} 轮开始（累计第 ${b.totalPhaseCount} 轮 · 同速先手：${b.tieFirstSide === 'blue' ? '蓝方' : '红方'}）━━`,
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
  // 7. 玩家指令编排（P1-01 编辑态隔离 + 恢复原指令撤销 + P1-07 智能普攻补全）
  // =========================================================
  function getCurrentPlanningSide() {
    if (!state.battle) return null;
    if (state.battle.stage === 'planning_blue') return 'blue';
    if (state.battle.stage === 'planning_red') return 'red';
    return null;
  }

  function getLegalTargetsForSkill(unit, skill, alreadyPickedIds = []) {
    const enemySide = unit.side === 'blue' ? 'red' : 'blue';
    const allEnemies = getAliveFieldUnits(enemySide);
    const visibleEnemies = getVisibleAliveFieldUnits(enemySide);
    const enemies = visibleEnemies.length > 0 ? visibleEnemies : allEnemies;
    const allies = getAliveFieldUnits(unit.side);
    const taunter = unit.mountedOnId ? null : getActiveTaunter(unit);

    if (skill.targetType === 'self') return [unit.id];
    if (skill.targetType === 'ally_single') return allies.map((a) => a.id);
    if (skill.targetType === 'ally_other') {
      const ownCard = getHostCardUnit(unit);
      return allies.filter((a) => a.id !== unit.id && (!ownCard || a.id !== ownCard.id)).map((a) => a.id);
    }
    if (skill.targetType === 'ally_other_command') {
      return getCommandEligibleAllies(unit).map((a) => a.id);
    }

    if (skill.targetType === 'enemy_single') {
      if (taunter && !isUnitStealthed(taunter)) return [taunter.id];
      return enemies.map((e) => e.id);
    }

    if (skill.targetType === 'enemy_multi_2') {
      const remaining = enemies.filter((e) => !alreadyPickedIds.includes(e.id));
      if (!taunter || isUnitStealthed(taunter)) return remaining.map((e) => e.id);
      const maxNeed = Math.min(2, enemies.length);
      const hasTaunter = alreadyPickedIds.includes(taunter.id);
      if (!hasTaunter && alreadyPickedIds.length === maxNeed - 1) {
        return [taunter.id];
      }
      return remaining.map((e) => e.id);
    }

    return [];
  }

  function getLegalTargetsForSpell(side, spellKey) {
    const allies = getAliveFieldUnits(side);
    if (spellKey === 'invisibility_spell') {
      // V1.0 5.2：当己方只剩 1 个单位时隐形会立刻解除，故提示不可对孤单单位隐形
      if (allies.length <= 1) return [];
      return allies.filter((a) => !a.stealthed).map((a) => a.id);
    }
    return allies.map((a) => a.id);
  }

  function selectSpellForPlanning(spellKey) {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!b || !side) return;
    const spellState = b.spells[side];
    if (!spellState || !spellState.owned.includes(spellKey) || spellState.used[spellKey]) return;

    // 再次点击已计划法术则取消本轮施放
    if (b.spellPlans[side][spellKey] && b.pendingSpellKey !== spellKey) {
      delete b.spellPlans[side][spellKey];
      renderBattle();
      return;
    }

    if (b.pendingSpellKey === spellKey) {
      b.pendingSpellKey = null;
      renderBattle();
      return;
    }

    const legal = getLegalTargetsForSpell(side, spellKey);
    if (legal.length === 0) return;

    b.pendingSkillId = null;
    b.pendingTargets = [];
    if (legal.length === 1 && spellKey === 'holy_talisman') {
      b.spellPlans[side][spellKey] = { spellKey, side, targetId: legal[0] };
      b.pendingSpellKey = null;
      renderBattle();
      return;
    }
    b.pendingSpellKey = spellKey;
    renderBattle();
  }

  function buildDefaultCommandSubPlans(targetCard) {
    const eligible = getCommandEligibleMembers(targetCard);
    return eligible.map((m) => {
      if (m.confused) {
        return { memberId: m.id, skillId: 'confused_attack', targets: [] };
      }
      const basic = getSkillDef(m, 'basic_attack');
      const legal = getLegalTargetsForSkill(m, basic, []);
      return {
        memberId: m.id,
        skillId: 'basic_attack',
        targets: legal.length > 0 ? [legal[0]] : []
      };
    });
  }

  function promptCommandSubPlans(flagbearer, targetCard) {
    const b = state.battle;
    const eligible = getCommandEligibleMembers(targetCard);
    if (eligible.length === 0) return Promise.resolve(null);

    return new Promise((resolve) => {
      $('commandModalTitle').textContent = `🚩 ${flagbearer.name}「指挥」→ ${targetCard.name}`;
      $('commandModalDesc').textContent =
        eligible.length > 1
          ? `选中骑乘组合，组合内以下 ${eligible.length} 名有余攻速的成员将在旗手移速顺位依次额外行动 1 次（各自消耗 1 攻速）。`
          : `为 ${targetCard.name} 选择在旗手移速顺位立即额外执行的行动（额外消耗自身 1 攻速，不恢复每回合技能次数）。`;

      const builder = $('commandBuilder');
      builder.innerHTML = '';

      const controls = [];

      eligible.forEach((m) => {
        const box = document.createElement('div');
        box.className = 'command-member-box';

        const head = document.createElement('div');
        head.className = 'command-member-head';
        head.innerHTML = `<span>${m.avatar} ${m.name}${m.mountedOnId ? ' (骑手)' : ''}</span><span>⚡ 当前攻速 ${m.ap}/${m.maxAp}</span>`;
        box.appendChild(head);

        if (m.confused) {
          const note = document.createElement('div');
          note.className = 'command-member-note';
          note.textContent = '🌀 该成员处于「混乱」状态：本次额外行动将被迫随机普攻一名可见友军（含自身）。';
          box.appendChild(note);
          controls.push({ member: m, confused: true });
          builder.appendChild(box);
          return;
        }

        const tpl = UNIT_TEMPLATES[m.templateKey];
        // 计算在自身常规计划之外，本回合仍可用的技能
        const usableSkills = tpl.skills.filter((sk) =>
          canUseSkill(m, sk, { overrideMinAp: 1, forbidNestedCommand: true })
        );

        const skillRow = document.createElement('div');
        skillRow.className = 'command-row';
        const sLabel = document.createElement('label');
        sLabel.textContent = '额外招式';
        const sSel = document.createElement('select');
        usableSkills.forEach((sk) => {
          const opt = document.createElement('option');
          opt.value = sk.id;
          opt.textContent = `${sk.name}`;
          sSel.appendChild(opt);
        });
        skillRow.appendChild(sLabel);
        skillRow.appendChild(sSel);
        box.appendChild(skillRow);

        const targetRow = document.createElement('div');
        targetRow.className = 'command-row';
        const tLabel = document.createElement('label');
        tLabel.textContent = '目标';
        const tSel = document.createElement('select');
        targetRow.appendChild(tLabel);
        targetRow.appendChild(tSel);
        box.appendChild(targetRow);

        const syncTargets = () => {
          const sk = getSkillDef(m, sSel.value);
          tSel.innerHTML = '';
          if (!sk || sk.targetType === 'self') {
            targetRow.classList.add('hidden');
            return;
          }
          targetRow.classList.remove('hidden');
          const legal = getLegalTargetsForSkill(m, sk, []);
          legal.forEach((tid) => {
            const tu = getUnitById(tid);
            if (!tu) return;
            const opt = document.createElement('option');
            opt.value = tid;
            opt.textContent = `${tu.avatar} ${tu.name} (❤️${fmtNum(tu.hp)}/${fmtNum(tu.maxHp)})`;
            tSel.appendChild(opt);
          });
        };
        sSel.addEventListener('change', syncTargets);
        syncTargets();

        controls.push({ member: m, confused: false, sSel, tSel });
        builder.appendChild(box);
      });

      const modal = $('commandModal');
      const finish = (val) => {
        closeModalRestoreFocus(modal);
        $('btnCommandConfirm').onclick = null;
        $('btnCommandCancel').onclick = null;
        $('btnCommandCancelTop').onclick = null;
        unregister();
        resolve(val);
      };
      const unregister = registerModalCanceler(() => {
        modal.classList.add('hidden');
        $('btnCommandConfirm').onclick = null;
        $('btnCommandCancel').onclick = null;
        $('btnCommandCancelTop').onclick = null;
        resolve(null);
      });

      $('btnCommandConfirm').onclick = () => {
        const subPlans = controls.map((c) => {
          if (c.confused) {
            return { memberId: c.member.id, skillId: 'confused_attack', targets: [] };
          }
          const sk = getSkillDef(c.member, c.sSel.value);
          if (!sk || sk.targetType === 'self') {
            return { memberId: c.member.id, skillId: c.sSel.value, targets: [c.member.id] };
          }
          if (sk.targetType === 'enemy_multi_2') {
            const firstId = c.tSel.value;
            const legal2 = getLegalTargetsForSkill(c.member, sk, [firstId]);
            const targets = legal2.length > 0 ? [firstId, legal2[0]] : [firstId];
            return { memberId: c.member.id, skillId: c.sSel.value, targets };
          }
          return { memberId: c.member.id, skillId: c.sSel.value, targets: c.tSel.value ? [c.tSel.value] : [] };
        });
        finish(subPlans);
      };
      $('btnCommandCancel').onclick = () => finish(null);
      $('btnCommandCancelTop').onclick = () => finish(null);

      openModalWithFocus(modal, $('btnCommandConfirm'));
    });
  }

  function selectSkillForActor(skillId) {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side || !b.selectedActorId) return;

    const actor = getUnitById(b.selectedActorId);
    if (!actor || actor.side !== side || actor.ap <= 0 || actor.confused) return;

    const skill = getSkillDef(actor, skillId);
    if (!skill || !canUseSkill(actor, skill)) return;

    b.pendingSpellKey = null;

    if (skill.targetType === 'self') {
      commitUnitPlan(actor, skill.id, [actor.id]);
      return;
    }

    const legal = getLegalTargetsForSkill(actor, skill, []);
    if (legal.length === 0) return;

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
    if (typeof window !== 'undefined') window.DemoAudio?.playSfx?.('select');
    renderBattle();
  }

  function cancelPendingSkill() {
    if (!state.battle || (!state.battle.pendingSkillId && !state.battle.pendingSpellKey)) return;
    state.battle.pendingSkillId = null;
    state.battle.pendingTargets = [];
    state.battle.pendingSpellKey = null;
    renderBattle();
  }

  async function handleUnitCardClick(clickedCardId) {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    const clicked = getUnitById(clickedCardId);
    if (!clicked || !clicked.alive || clicked.mountedOnId !== null) return;

    // 场外法术选目标
    if (b.pendingSpellKey) {
      const legalSpellIds = getLegalTargetsForSpell(side, b.pendingSpellKey);
      if (legalSpellIds.includes(clickedCardId)) {
        b.spellPlans[side][b.pendingSpellKey] = {
          spellKey: b.pendingSpellKey,
          side,
          targetId: clickedCardId
        };
        b.pendingSpellKey = null;
        renderBattle();
        return;
      }
      b.pendingSpellKey = null;
      if (clicked.side === side) selectCardForPlanning(clicked);
      else renderBattle();
      return;
    }

    if (b.pendingSkillId && b.selectedActorId) {
      const actor = getUnitById(b.selectedActorId);
      const skill = getSkillDef(actor, b.pendingSkillId);
      const legalIds = getLegalTargetsForSkill(actor, skill, b.pendingTargets);

      if (legalIds.includes(clickedCardId)) {
        if (skill.id === 'command') {
          const subPlans = await promptCommandSubPlans(actor, clicked);
          if (!subPlans || !state.battle || getCurrentPlanningSide() !== side) return;
          commitUnitPlan(actor, skill.id, [clickedCardId], { commandSubPlans: subPlans });
          return;
        }

        b.pendingTargets.push(clickedCardId);
        const enemySide = actor.side === 'blue' ? 'red' : 'blue';
        const visibleCount = getVisibleAliveFieldUnits(enemySide).length || getAliveFieldUnits(enemySide).length;
        const needCount =
          skill.targetType === 'enemy_multi_2'
            ? Math.min(2, visibleCount)
            : 1;

        if (b.pendingTargets.length >= needCount) {
          commitUnitPlan(actor, skill.id, [...b.pendingTargets]);
        } else {
          renderBattle();
        }
        return;
      }

      if (clicked.side === side && !skill.targetType.startsWith('ally')) {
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
    const members = getComboMembers(cardUnit);
    const actingMembers = members.filter((m) => m.ap > 0);
    if (actingMembers.length === 0) return;

    b.selectedCardId = cardUnit.id;
    b.pendingSkillId = null;
    b.pendingTargets = [];
    b.pendingSpellKey = null;

    const firstUnplanned = actingMembers.find((m) => !b.plans[cardUnit.side][m.id]);
    b.selectedActorId = (firstUnplanned || actingMembers[0]).id;
    renderBattle();
  }

  function clonePlan(plan) {
    if (!plan) return null;
    return {
      unitId: plan.unitId,
      skillId: plan.skillId,
      targets: [...plan.targets],
      commandSubPlans: plan.commandSubPlans
        ? plan.commandSubPlans.map((sp) => ({ ...sp, targets: [...sp.targets] }))
        : undefined
    };
  }

  function commitUnitPlan(actor, skillId, targetIds, extra = {}) {
    const b = state.battle;
    const prevPlan = clonePlan(b.plans[actor.side][actor.id]);
    b.planUndoStack.push({ side: actor.side, unitId: actor.id, prevPlan });
    b.plans[actor.side][actor.id] = {
      unitId: actor.id,
      skillId,
      targets: [...targetIds],
      ...(extra.commandSubPlans ? { commandSubPlans: extra.commandSubPlans } : {})
    };
    b.pendingSkillId = null;
    b.pendingTargets = [];
    b.pendingSpellKey = null;

    // 若同坐骑组合内还有其他尚未编排的成员，自动切到下一位骑手
    const hostCard = getHostCardUnit(actor);
    if (hostCard) {
      const nextInCombo = getComboMembers(hostCard).find(
        (m) => m.id !== actor.id && m.ap > 0 && !b.plans[actor.side][m.id]
      );
      if (nextInCombo) {
        b.selectedCardId = hostCard.id;
        b.selectedActorId = nextInCombo.id;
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

  // P1-01：撤销恢复上一条完整指令快照（若原为未设置则清空）
  function undoLastPlan() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;
    while (b.planUndoStack.length > 0) {
      const entry = b.planUndoStack.pop();
      const u = getUnitById(entry.unitId);
      if (entry.side === side && u && !u.confused) {
        if (entry.prevPlan) {
          b.plans[side][entry.unitId] = clonePlan(entry.prevPlan);
        } else {
          delete b.plans[side][entry.unitId];
        }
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

      const prevPlan = clonePlan(b.plans[side][u.id]);
      if (skill.targetType === 'self') {
        b.planUndoStack.push({ side, unitId: u.id, prevPlan });
        b.plans[side][u.id] = { unitId: u.id, skillId: skill.id, targets: [u.id] };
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
          b.planUndoStack.push({ side, unitId: u.id, prevPlan });
          b.plans[side][u.id] = { unitId: u.id, skillId: skill.id, targets: picked.slice(0, need) };
        }
      } else {
        const chosen = validPrevTargets[0] || legal[0];
        b.planUndoStack.push({ side, unitId: u.id, prevPlan });
        b.plans[side][u.id] = { unitId: u.id, skillId: skill.id, targets: [chosen] };
      }
    });

    b.pendingSkillId = null;
    b.pendingTargets = [];
    selectFirstUnplannedForSide(side);
    renderBattle();
  }

  // P1-07：智能普攻补全（估算已有队友伤害，避免把 12 只普攻全砸在第一个快死的目标上）
  function autoFillBasicAttacks() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    const estDmg = {};
    // 统计己方已编排攻击的预估伤害
    Object.values(b.plans[side]).forEach((plan) => {
      const actor = getUnitById(plan.unitId);
      if (!actor || plan.skillId === 'confused_attack') return;
      const sk = getSkillDef(actor, plan.skillId);
      if (!sk || !sk.multiplier) return;
      plan.targets.forEach((tid) => {
        const t = getUnitById(tid);
        if (t && t.side !== side) {
          estDmg[tid] = (estDmg[tid] || 0) + aiEstimateDamage(actor, t, sk.multiplier, sk.attackDodge ?? 1, false);
        }
      });
    });

    getRequiredPlanActors(side).forEach((u) => {
      if (b.plans[side][u.id] || u.confused) return;
      const basic = getSkillDef(u, 'basic_attack');
      const legalIds = getLegalTargetsForSkill(u, basic, []);
      const legalEnemies = legalIds.map(getUnitById).filter(Boolean);
      if (legalEnemies.length === 0) return;

      // 优先选择尚未被队友预估击杀、且剩余有效生命最低的敌人
      const sorted = [...legalEnemies].sort((a, c) => {
        const remA = a.hp + a.shield - (estDmg[a.id] || 0);
        const remC = c.hp + c.shield - (estDmg[c.id] || 0);
        const deadA = remA <= 0 ? 1 : 0;
        const deadC = remC <= 0 ? 1 : 0;
        if (deadA !== deadC) return deadA - deadC;
        return remA - remC;
      });
      const chosen = sorted[0];
      estDmg[chosen.id] = (estDmg[chosen.id] || 0) + aiEstimateDamage(u, chosen, 1.0, 1, false);

      b.planUndoStack.push({ side, unitId: u.id, prevPlan: null });
      b.plans[side][u.id] = {
        unitId: u.id,
        skillId: 'basic_attack',
        targets: [chosen.id]
      };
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
    b.spellPlans[side] = {};
    b.planUndoStack = b.planUndoStack.filter((h) => h.side !== side);
    autoFillConfusedActors(side);
    b.pendingSkillId = null;
    b.pendingTargets = [];
    b.pendingSpellKey = null;
    selectFirstUnplannedForSide(side);
    renderBattle();
  }

  async function handleCommitSide() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    // P1-01：若正在编辑待选目标（技能或法术），禁止误锁定旧指令
    if (!b || !side || b.pendingSkillId || b.pendingSpellKey) return;

    const token = b.token;
    const required = getRequiredPlanActors(side);
    const plannedCount = required.filter((u) => Boolean(b.plans[side][u.id])).length;
    if (plannedCount < required.length) return;

    if (side === 'blue') {
      if (typeof window !== 'undefined') window.DemoAudio?.playSfx?.('lock');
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
  // 8. 全 10 角色 + 2 场外法术四档难度 AI 决策（V1.0）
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
    if (hasTenacity(target) && dmg > 0) {
      dmg = Math.max(0, dmg - 1);
    }
    return dmg;
  }

  function generateAiSpellPlans(diff, enemies) {
    const b = state.battle;
    const redSpells = b.spells && b.spells.red;
    if (!redSpells || redSpells.owned.length === 0) return;

    const allies = getAliveFieldUnits('red');
    if (allies.length === 0) return;

    const coreScore = (u) => {
      let sc = u.cost * 10 + u.atk * 4;
      if (u.templateKey === 'knight' || u.templateKey === 'ogre') sc += 25;
      if (u.templateKey === 'mage_apprentice' || u.templateKey === 'goblin_shaman' || u.templateKey === 'flagbearer') sc += 22;
      if (getAliveRiders(u).length > 0) sc += 28;
      return sc;
    };

    // 大师先上隐形保护最高价值脆皮核心，再给可见主核套神圣护符避免双重保护浪费
    if (
      diff === 'master' &&
      redSpells.owned.includes('invisibility_spell') &&
      !redSpells.used.invisibility_spell &&
      allies.length >= 2
    ) {
      const stealthScore = (u) => {
        let sc = 40 - u.hp * 0.5 + u.cost * 9 + u.atk * 4;
        if (['mage_apprentice', 'goblin_shaman', 'flagbearer'].includes(u.templateKey)) sc += 34;
        if (u.templateKey === 'knight' || u.templateKey === 'ogre') sc += 26;
        if (u.templateKey === 'swordsman') sc += 18;
        if (u.templateKey === 'shieldbearer' || u.templateKey === 'jungle_boar') sc -= 28;
        return sc;
      };
      const pick = [...allies]
        .filter((a) => !a.stealthed)
        .sort((a, c) => stealthScore(c) - stealthScore(a))[0];
      if (pick) {
        b.spellPlans.red.invisibility_spell = {
          spellKey: 'invisibility_spell',
          side: 'red',
          targetId: pick.id
        };
      }
    }

    // 1) 神圣护符：面对敌方嘲讽/魔法球/萨满/哥布林时庇护我方高价值可见核心
    if (redSpells.owned.includes('holy_talisman') && !redSpells.used.holy_talisman) {
      const hasDebuffer = enemies.some(
        e => [e, ...getAliveRiders(e)].some(m => m.ap > 0 && !m.confused && (
          (m.templateKey === 'shieldbearer' && canUseSkill(m, getSkillDef(m,'taunt'))) ||
          (m.templateKey === 'mage_apprentice' && !m.usedSkillsThisRound.magic_ball) ||
          (m.templateKey === 'goblin_shaman' && (!m.usedSkillsThisRound.chaos_magic || !m.usedSkillsThisRound.curse_magic)) ||
          m.templateKey === 'goblin'))
      );
      const triggerChance = { easy: 0.35, normal: 0.65, hard: 0.92, master: 1 }[diff];
      if (hasDebuffer && battleRand() < triggerChance) {
        const bestTarget = [...allies]
          .filter((a) => !a.holyProtectedThisRound && !a.stealthed && a.id !== b.spellPlans.red.invisibility_spell?.targetId)
          .sort((a, c) => {
            const flagBoostA = diff === 'master' && a.templateKey === 'flagbearer' ? 28 : 0;
            const flagBoostC = diff === 'master' && c.templateKey === 'flagbearer' ? 28 : 0;
            return (coreScore(c) + flagBoostC) - (coreScore(a) + flagBoostA);
          })[0];
        if (bestTarget) {
          b.spellPlans.red.holy_talisman = {
            spellKey: 'holy_talisman',
            side: 'red',
            targetId: bestTarget.id
          };
        }
      }
    }

    // 2) 隐形法术：己方 >= 2 单位时为高价值脆皮核心或关键输出上永久隐形（非大师沿用原概率分层）
    if (
      diff !== 'master' &&
      redSpells.owned.includes('invisibility_spell') &&
      !redSpells.used.invisibility_spell &&
      allies.length >= 2
    ) {
      const triggerChance = diff === 'easy' ? 0.45 : diff === 'normal' ? 0.72 : 0.95;
      if (battleRand() < triggerChance) {
        const stealthScore = (u) => {
          let sc = 40 - u.hp * 0.6 + u.cost * 8;
          if (['mage_apprentice', 'goblin_shaman', 'flagbearer'].includes(u.templateKey)) sc += 32;
          if (u.templateKey === 'knight' || u.templateKey === 'swordsman') sc += 20;
          if (u.templateKey === 'shieldbearer' || u.templateKey === 'jungle_boar') sc -= 25;
          return sc;
        };
        const pick = [...allies]
          .filter((a) => !a.stealthed && a.id !== b.spellPlans.red.holy_talisman?.targetId)
          .sort((a, c) => stealthScore(c) - stealthScore(a))[0];
        if (pick) {
          b.spellPlans.red.invisibility_spell = {
            spellKey: 'invisibility_spell',
            side: 'red',
            targetId: pick.id
          };
        }
      }
    }
  }

  function buildAiCommandSubPlans(targetCard, legalEnemies, isTactical) {
    const eligible = getCommandEligibleMembers(targetCard);
    return eligible.map((m) => {
      if (m.confused) {
        return { memberId: m.id, skillId: 'confused_attack', targets: [] };
      }
      const basic = getSkillDef(m, 'basic_attack');
      const mEnemies = getLegalTargetsForSkill(m, basic, []).map(getUnitById).filter(Boolean);
      const pool = mEnemies.length > 0 ? mEnemies : legalEnemies;
      const bestEnemy = [...pool].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
      if (!bestEnemy) return { memberId: m.id, skillId: 'basic_attack', targets: [] };

      if (isTactical) {
        // 优先挑选高倍率爆发技能打额外行动
        const priorityBurst = ['pursuit', 'ogre_smash', 'heavy_strike', 'bloodthirst', 'assassinate', 'magic_ball', 'curse_magic'];
        for (const skId of priorityBurst) {
          const sk = getSkillDef(m, skId);
          if (sk && canUseSkill(m, sk, { overrideMinAp: 1, forbidNestedCommand: true })) {
            return { memberId: m.id, skillId: sk.id, targets: [bestEnemy.id] };
          }
        }
      }
      return { memberId: m.id, skillId: 'basic_attack', targets: [bestEnemy.id] };
    });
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
      } else if (sk.targetType === 'ally_other') {
        const otherAllies = getAliveFieldUnits('red').filter((a) => a.id !== u.id);
        const pick = otherAllies[Math.floor(battleRand() * otherAllies.length)];
        if (pick) b.plans.red[u.id] = { unitId: u.id, skillId: sk.id, targets: [pick.id] };
        else b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [legalEnemies[0].id] };
      } else if (sk.targetType === 'ally_other_command') {
        const cands = getCommandEligibleAllies(u);
        const pick = cands[Math.floor(battleRand() * cands.length)];
        if (pick) {
          b.plans.red[u.id] = {
            unitId: u.id,
            skillId: sk.id,
            targets: [pick.id],
            commandSubPlans: buildAiCommandSubPlans(pick, legalEnemies, false)
          };
        } else {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [legalEnemies[0].id] };
        }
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
    const blueHasBurst = hasUnspentEnemyBurst(enemies.flatMap(getComboMembers));
    const inStalemate = b.stagnantRounds >= 2;
    const blueAggroRate =
      b.aiMemory && b.aiMemory.bluePhase1Checks > 0
        ? b.aiMemory.bluePhase1Bursts / b.aiMemory.bluePhase1Checks
        : 0.6;

    const plannedDmg = {};
    const plannedBlockBroken = new Set();
    const plannedCursed = new Set();
    const plannedConfused = new Set();
    const plannedShielded = new Set();
    // 同步本回合实际已经触发过的哥布林侵略记录
    const plannedAggressionHit = new Set(
      (b.aggressionRecords || []).map((r) => `${r.goblinId}::${r.targetId}`)
    );
    let teamPlannedTaunt = false;

    const getRemEffHp = (e) => Math.max(0, e.hp + e.shield - (plannedDmg[e.id] || 0));
    const addPlannedDmg = (e, dmg) => {
      plannedDmg[e.id] = (plannedDmg[e.id] || 0) + dmg;
    };

    const scoreTarget = (e, attacker, isHeavyNuke = false, attackDodge = 1) => {
      const remHp = getRemEffHp(e);
      if (remHp <= 0) return -500;

      let sc = 40 - remHp * 0.9;
      if (remHp <= 10) sc += 22;
      if (e.goblinMarkList && e.goblinMarkList.some((m) => m.shamanSide === 'red')) sc += 36;
      if (e.curses.length > 0 || plannedCursed.has(e.id)) sc += 24;
      sc += e.atk * Math.max(1, e.ap) * 1.5;

      const blockUp = e.blockActive && !plannedBlockBroken.has(e.id);
      if (blockUp) sc += isHeavyNuke ? -90 : 8;
      if (getEffectiveDodge(e) >= 2) sc += attackDodge >= 2 ? 42 : -120;

      if (isMaster) {
        const hasLiveLightning = b.pendingLightnings.some(
          (l) => l.casterId === e.id && l.triggerRound === b.round + 1
        );
        if (hasLiveLightning) sc += 95;

        const blueHasKnight = blueAllAlive.some((u) => u.templateKey === 'knight');
        if (blueHasKnight && blueAllAlive.length === 2) {
          if (e.templateKey === 'knight') sc += 75;
          else sc -= 55;
        }
      }
      return sc;
    };

    const roleOrder = {
      shieldbearer: 1,
      flagbearer: 2,
      goblin_shaman: 3,
      goblin: 4,
      wolf: 5,
      jungle_boar: 6,
      mage_apprentice: 7,
      swordsman: 8,
      knight: 9,
      ogre: 10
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

      // 最高优先级通用斩杀：若仅剩最后 1 名敌人且当前单位能直接单杀终结战局，立刻斩杀！
      if (enemies.length === 1) {
        const lastEnemy = legalEnemies[0];
        if (lastEnemy && getRemEffHp(lastEnemy) > 0) {
          const attackSkills = UNIT_TEMPLATES[u.templateKey].skills
            .filter((sk) => sk.targetType === 'enemy_single' && sk.multiplier && sk.id !== 'mini_lightning' && canUseSkill(u, sk))
            .sort((a, c) => a.multiplier - c.multiplier); // 能用普攻收就不交大招，普攻不够再交爆发
          const killerSkill = attackSkills.find((sk) => {
            const dmg = aiEstimateDamage(u, lastEnemy, sk.multiplier, sk.attackDodge ?? 1, plannedBlockBroken.has(lastEnemy.id));
            return dmg >= getRemEffHp(lastEnemy);
          });
          if (killerSkill) {
            const dmg = aiEstimateDamage(u, lastEnemy, killerSkill.multiplier, killerSkill.attackDodge ?? 1, plannedBlockBroken.has(lastEnemy.id));
            if (lastEnemy.blockActive) plannedBlockBroken.add(lastEnemy.id);
            addPlannedDmg(lastEnemy, dmg);
            b.plans.red[u.id] = { unitId: u.id, skillId: killerSkill.id, targets: [lastEnemy.id] };
            return;
          }
        }
      }

      // 1) 盾卫
      if (u.templateKey === 'shieldbearer') {
        const taunt = getSkillDef(u, 'taunt');
        const guard = getSkillDef(u, 'guard');

        if (canUseSkill(u, taunt) && !teamPlannedTaunt && !inStalemate && (blueHasBurst || (b.phase === 1 && enemies.length >= 2))) {
          const picked = [];
          const taunter = getActiveTaunter(u);
          if (taunter) picked.push(taunter.id);
          const threatSorted = [...enemies].sort((a, c) => {
            const sA = (a.confused ? -40 : 0) + a.atk * Math.max(1, a.ap) * 2 + (a.blockActive ? 10 : 0);
            const sC = (c.confused ? -40 : 0) + c.atk * Math.max(1, c.ap) * 2 + (c.blockActive ? 10 : 0);
            return sC - sA;
          });
          for (const e of threatSorted) {
            if (picked.length >= Math.min(2, enemies.length)) break;
            if (!picked.includes(e.id)) picked.push(e.id);
          }
          teamPlannedTaunt = true;
          // 修正：先按当前是否格挡计算嘲讽伤害，再标记破格挡
          picked.forEach((eid) => {
            const e = getUnitById(eid);
            if (!e) return;
            const dmg = aiEstimateDamage(u, e, 0.5, 1, plannedBlockBroken.has(e.id));
            addPlannedDmg(e, dmg);
            if (e.blockActive) plannedBlockBroken.add(e.id);
          });
          b.plans.red[u.id] = { unitId: u.id, skillId: 'taunt', targets: picked };
          return;
        }

        if (canUseSkill(u, guard) && !inStalemate) {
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
        const dmg = aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id));
        if (t.blockActive) plannedBlockBroken.add(t.id);
        addPlannedDmg(t, dmg);
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 2) 哥布林萨满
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
            const dmg = aiEstimateDamage(u, chaosTarget, 1.0, 1, plannedBlockBroken.has(chaosTarget.id));
            if (chaosTarget.blockActive) plannedBlockBroken.add(chaosTarget.id);
            addPlannedDmg(chaosTarget, dmg);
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
            const dmg = aiEstimateDamage(u, curseTarget, 2.0, 1, plannedBlockBroken.has(curseTarget.id));
            if (curseTarget.blockActive) plannedBlockBroken.add(curseTarget.id);
            addPlannedDmg(curseTarget, dmg);
            b.plans.red[u.id] = { unitId: u.id, skillId: 'curse_magic', targets: [curseTarget.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        const dmg = aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id));
        if (t.blockActive) plannedBlockBroken.add(t.id);
        addPlannedDmg(t, dmg);
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 3) 哥布林
      if (u.templateKey === 'goblin') {
        const evade = getSkillDef(u, 'evade');
        const assassinate = getSkillDef(u, 'assassinate');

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

        const blockingEnemy = legalEnemies.find((e) => e.blockActive && !plannedBlockBroken.has(e.id));
        if (blockingEnemy && aiActors.length >= 2) {
          const dmg = aiEstimateDamage(u, blockingEnemy, 1.0, 1, false);
          plannedBlockBroken.add(blockingEnemy.id);
          addPlannedDmg(blockingEnemy, dmg);
          b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [blockingEnemy.id] };
          return;
        }

        if (canUseSkill(u, assassinate)) {
          const t = [...legalEnemies].sort(
            (a, c) => scoreTarget(c, u, false, 2) - scoreTarget(a, u, false, 2)
          )[0];
          const dmg = aiEstimateDamage(u, t, 2.0, 2, plannedBlockBroken.has(t.id));
          addPlannedDmg(t, dmg);
          if (dmg > t.shield) plannedAggressionHit.add(`${u.id}::${t.id}`);
          b.plans.red[u.id] = { unitId: u.id, skillId: 'assassinate', targets: [t.id] };
          return;
        }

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

      // 4) 座狼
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

      // 5) 魔法学徒
      if (u.templateKey === 'mage_apprentice') {
        const lightning = getSkillDef(u, 'mini_lightning');
        const ball = getSkillDef(u, 'magic_ball');

        if (canUseSkill(u, lightning) && u.hp >= 11) {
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

      // 6) 剑士
      if (u.templateKey === 'swordsman') {
        const heavy = getSkillDef(u, 'heavy_strike');
        const block = getSkillDef(u, 'block');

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

        const isLowOrExposed = u.hp <= 18 || alliesField.every((a) => a.hp + a.shield >= u.hp + u.shield);
        const blockChance = isMaster
          ? (isLowOrExposed && blueAggroRate >= 0.4 ? 0.55 : isLowOrExposed ? 0.38 : 0.2)
          : 0.35;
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
        const dmg = aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id));
        if (t.blockActive) plannedBlockBroken.add(t.id);
        addPlannedDmg(t, dmg);
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 7) 骑士（修复 P1-11：只要追击能立刻斩杀任意高价值或先手威胁目标，不再额外要求逐风或人数条件）
      if (u.templateKey === 'knight') {
        const wind = getSkillDef(u, 'wind_chaser');
        const pursuit = getSkillDef(u, 'pursuit');
        const slowerEnemies = legalEnemies.filter((e) => getEffectiveSpd(e) < getEffectiveSpd(u));

        if (canUseSkill(u, pursuit)) {
          const instantKill = [...legalEnemies]
            .filter((e) => getRemEffHp(e) > 0 && getEffectiveDodge(e) <= 1 && (!e.blockActive || plannedBlockBroken.has(e.id)))
            .sort((a, c) => scoreTarget(c, u, true) - scoreTarget(a, u, true))
            .find((e) => aiEstimateDamage(u, e, 3.0, 1, plannedBlockBroken.has(e.id)) >= getRemEffHp(e));
          if (instantKill) {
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

      // 8) 食人魔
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
        return;
      }

      // 9) 旗手（鼓舞光环 + 指挥主力再动 + 全体/单体助阵）
      if (u.templateKey === 'flagbearer') {
        const cmd = getSkillDef(u, 'command');
        const rallyAll = getSkillDef(u, 'rally_all');
        const rallySingle = getSkillDef(u, 'rally_single');

        if (canUseSkill(u, cmd) && !(isMaster && b.phase === 1 && alliesField.length >= 3 && !blueHasBurst)) {
          const eligibleAllies = getCommandEligibleAllies(u).sort((a, c) => {
            const scoreA = a.atk * 4 + getAliveRiders(a).length * 14 + (['knight', 'ogre', 'swordsman'].includes(a.templateKey) ? 16 : 0);
            const scoreC = c.atk * 4 + getAliveRiders(c).length * 14 + (['knight', 'ogre', 'swordsman'].includes(c.templateKey) ? 16 : 0);
            return scoreC - scoreA;
          });
          if (eligibleAllies.length > 0) {
            const pick = eligibleAllies[0];
            b.plans.red[u.id] = {
              unitId: u.id,
              skillId: 'command',
              targets: [pick.id],
              commandSubPlans: buildAiCommandSubPlans(pick, legalEnemies, true)
            };
            return;
          }
        }

        if (canUseSkill(u, rallyAll) && getAliveUnits('red').length >= 3) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'rally_all', targets: [u.id] };
          return;
        }

        if (canUseSkill(u, rallySingle)) {
          const carry = [...alliesField].sort((a, c) => c.atk * 5 + c.cost * 3 - (a.atk * 5 + a.cost * 3))[0] || u;
          b.plans.red[u.id] = { unitId: u.id, skillId: 'rally_single', targets: [carry.id] };
          return;
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id)));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 10) 丛林野猪（高血坚韧坦 + 炒猪排救治核心队友）
      if (u.templateKey === 'jungle_boar') {
        const heavyRoast = getSkillDef(u, 'roast_pork_heavy');
        const lightRoast = getSkillDef(u, 'roast_pork_light');
        const otherAllies = alliesField.filter((a) => a.id !== u.id && a.hp < a.maxHp);

        if (otherAllies.length > 0) {
          const needHeal = [...otherAllies].sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
          const missing = needHeal.maxHp - needHeal.hp;
          if (canUseSkill(u, heavyRoast) && u.hp >= 22 && (missing >= 16 || needHeal.hp / needHeal.maxHp <= 0.55)) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'roast_pork_heavy', targets: [needHeal.id] };
            return;
          }
          if (canUseSkill(u, lightRoast) && u.hp >= 15 && (missing >= 8 || needHeal.hp / needHeal.maxHp <= 0.72)) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'roast_pork_light', targets: [needHeal.id] };
            return;
          }
        }

        const t = [...legalEnemies].sort((a, c) => scoreTarget(c, u, false) - scoreTarget(a, u, false))[0];
        addPlannedDmg(t, aiEstimateDamage(u, t, 1.0, 1, plannedBlockBroken.has(t.id)));
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
      }
    });
  }

  // 只在己方锁定前协调。常规行动和所有指挥子行动共用成员的攻速及限次。
  function coordinateAiPlans(side, diff) {
    const plans = state.battle.plans[side];
    const advanced = diff === 'hard' || diff === 'master';
    const master = diff === 'master';
    const remaining = new Map();
    const claimed = new Map();
    const healed = new Map();
    const blocked = new Set();
    const controlled = new Set();
    const bonusCount = new Map();
    const ridersFirst = getActiveSettings().mountOrder === 'goblin_first';
    const cards = getAliveFieldUnits(side);
    const priority = u => plans[u.id]?.skillId === 'taunt' ? Infinity : getEffectiveSpd(u);
    cards.sort((a,b) => priority(b) - priority(a) || a.orderIndex - b.orderIndex);
    const members = u => ridersFirst ? [...getAliveRiders(u), u] : [u, ...getAliveRiders(u)];

    function prepare(actor, plan, bonus) {
      if (!plan || actor.confused || plan.skillId === 'confused_attack') return;
      let skill = getSkillDef(actor, plan.skillId);
      const legal = getLegalTargetsForSkill(actor, getSkillDef(actor, 'basic_attack'), []).map(getUnitById).filter(Boolean);
      if (!legal.length) return;
      const basic = () => {
        skill = getSkillDef(actor, 'basic_attack');
        plan.skillId = skill.id;
        if (!legal.some(e => e.id === plan.targets[0])) plan.targets = [legal[0].id];
      };
      if (!skill || (bonus && skill.id === 'command')) basic();
      const usage = getSkillUsageKey(skill);
      const key = actor.id + ':' + usage;
      if ((actor.usedSkillsThisRound[usage] || 0) + (claimed.get(key) || 0) >= getSkillLimit(skill)) basic();
      if (skill.id === 'command') {
        const target = getUnitById(plan.targets[0]);
        const subs = new Map((plan.commandSubPlans || []).map(p => [p.memberId, p]));
        plan.commandSubPlans = [];
        if (target) {
          for (const m of members(target)) {
            const sub = subs.get(m.id);
            const n = bonusCount.get(m.id) || 0;
            if (!sub || m.ap < n + 2) continue;
            bonusCount.set(m.id, n + 1);
            prepare(m, sub, true);
            plan.commandSubPlans.push(sub);
          }
        }
        if (plan.commandSubPlans.length) return;
        basic();
      }
      if (skill.healRatio) {
        const ally = getUnitById(plan.targets[0]);
        const need = ally ? ally.maxHp - ally.hp - (healed.get(ally.id) || 0) : 0;
        if (need <= calcScaledDamage(actor.maxHp, skill.selfCostRatio)) basic();
        else healed.set(ally.id, (healed.get(ally.id) || 0) + calcScaledDamage(actor.maxHp, skill.healRatio));
      }
      if (advanced && skill.id === 'chaos_magic' && legal.every(e =>
        e.holyProtectedThisRound || e.confused || controlled.has(e.id))) basic();
      // 大师在速度顺位重查斩杀。保留骑士追击连段，避免把延迟伤害算进本轮。
      if (master && !bonus && skill.id !== 'command' && skill.id !== 'taunt' && !skill.healRatio &&
          !['guard','rally_all','rally_single','chaos_magic'].includes(skill.id)) {
        let finisher = null;
        for (const e of legal) {
          const health = remaining.get(e.id) ?? e.hp + e.shield;
          if (health <= 0) continue;
          for (const option of UNIT_TEMPLATES[actor.templateKey].skills) {
            if (option.targetType !== 'enemy_single' || !option.multiplier || option.id === 'mini_lightning' ||
                !canUseSkill(actor, option) || claimed.has(actor.id + ':' + getSkillUsageKey(option))) continue;
            const mult = option.id === 'bloodthirst' && health < e.maxHp ? option.injuredMultiplier : option.multiplier;
            const damage = aiEstimateDamage(actor, e, mult, option.attackDodge, blocked.has(e.id));
            if (damage < health) continue;
            const score = (option.id === 'pursuit' && legal.length > 1 ? 20 : 0) +
              (hasUnspentEnemyBurst([e]) ? 15 : 0) + e.atk * e.ap - (damage - health);
            if (!finisher || score > finisher.score) finisher = { score, option, e };
          }
        }
        if (finisher) {
          skill = finisher.option;
          plan.skillId = skill.id;
          plan.targets = [finisher.e.id];
        }
      }
      const chosenKey = actor.id + ':' + getSkillUsageKey(skill);
      if (skill.isSkill) claimed.set(chosenKey, (claimed.get(chosenKey) || 0) + 1);
      if (skill.targetType !== 'enemy_single' || !skill.multiplier || skill.id === 'mini_lightning') return;
      const hp = e => remaining.get(e.id) ?? (e.hp + e.shield);
      const hit = e => aiEstimateDamage(actor, e, skill.id === 'bloodthirst' && hp(e) < e.maxHp ?
        skill.injuredMultiplier : skill.multiplier, skill.attackDodge, blocked.has(e.id));
      const score = e => {
        const value = hp(e);
        if (value <= 0) return -10000;
        const dmg = hit(e);
        if (skill.id === 'chaos_magic' && (e.holyProtectedThisRound || e.confused || controlled.has(e.id))) return -500;
        const kill = dmg >= value;
        const threat = [e, ...getAliveRiders(e)].reduce((sum,m) => sum +
          (m.confused ? 0 : m.atk * m.ap + (hasUnspentEnemyBurst([m]) ? 9 : 0)), 0);
        const damaged = e.hp < e.maxHp || remaining.has(e.id);
        let sc = (e.id === plan.targets[0] ? 35 : 0) + (kill ? 120 : 0) - (dmg ? 0 : 80);
        if (advanced && damaged) sc += 55; // 保持团队集火连续性，避免把伤害摊散到满血目标
        if (master) {
          const actsSoon = getEffectiveSpd(e) <= getEffectiveSpd(getHostCardUnit(actor) || actor);
          if (kill && actsSoon && e.ap > 0) sc += 45; // 先手击杀直接截断敌方本轮待执行动作
          if (kill && skill.id === 'pursuit' && legal.length > 1) sc += 32;
          sc += threat * (skill.id === 'chaos_magic' ? 2.1 : 0.25);
          sc += e.curses.length * 8 - (kill ? Math.min(12, Math.max(0, dmg - value) * 0.5) : 0);
          if (controlled.has(e.id) && !kill) sc -= 18;
        }
        return sc;
      };
      const original = legal.find(e => e.id === plan.targets[0]) || legal[0];
      const target = advanced || (diff === 'normal' && hp(original) <= 0)
        ? [...legal].sort((a,b) => score(b) - score(a))[0] : original;
      plan.targets = [target.id];
      if (skill.id === 'chaos_magic') controlled.add(target.id);
      if (actor.templateKey === 'mage_apprentice' && skill.isSkill) return;
      remaining.set(target.id, hp(target) - hit(target));
      blocked.add(target.id);
    }
    cards.forEach(card => members(card).forEach(m => prepare(m, plans[m.id], false)));
  }

  // 大师级 1-ply 联合规划优化器：严格仅基于公开场面状态，通过 2 轮坐标上升搜索最优合法 (技能, 目标) 组合
  function optimizeMasterPlans(side) {
    const b = state.battle;
    if (!b) return;
    const plans = b.plans[side];
    const enemySide = side === 'red' ? 'blue' : 'red';
    const cards = getAliveFieldUnits(side);
    const enemies = getVisibleAliveFieldUnits(enemySide);
    if (!cards.length || !enemies.length) return;
    const ridersFirst = getActiveSettings().mountOrder === 'goblin_first';
    const members = u => ridersFirst ? [...getAliveRiders(u), u] : [u, ...getAliveRiders(u)];
    const allActors = cards.flatMap(members).filter(m => m.alive && m.ap > 0 && !m.confused);
    const actorIds = new Set(allActors.map(m => m.id));
    const enemyHasBurst = hasUnspentEnemyBurst(enemies.flatMap(c => [c, ...getAliveRiders(c)]));

    const evaluateJoint = () => {
      const remHp = new Map(enemies.map(e => [e.id, e.hp + e.shield]));
      const blkSet = new Set();
      const ctrlSet = new Set();
      const tauntSet = new Set();
      const usedCount = new Map();
      const apUsed = new Map();
      const shielded = new Map();
      const healed = new Map();
      let score = 0;

      const sortedCards = [...cards].sort((a, c) => {
        const pa = plans[a.id]?.skillId === 'taunt' ? Infinity : getEffectiveSpd(a);
        const pc = plans[c.id]?.skillId === 'taunt' ? Infinity : getEffectiveSpd(c);
        return pc - pa || a.orderIndex - c.orderIndex;
      });

      const evalOne = (actor, plan, isBonus) => {
        if (!plan || actor.confused || plan.skillId === 'confused_attack') return;
        const sk = getSkillDef(actor, plan.skillId);
        if (!sk) return;
        const usageKey = actor.id + ':' + getSkillUsageKey(sk);
        const used = (actor.usedSkillsThisRound[getSkillUsageKey(sk)] || 0) + (usedCount.get(usageKey) || 0);
        const spent = apUsed.get(actor.id) || 0;
        if (used >= getSkillLimit(sk) || actor.ap - spent < (isBonus ? 1 : sk.apCost || 1)) {
          score -= 400; // 非法资源冲突惩罚
          return;
        }
        usedCount.set(usageKey, (usedCount.get(usageKey) || 0) + 1);
        apUsed.set(actor.id, spent + (isBonus ? 1 : sk.apCost || 1));

        if (sk.id === 'command') {
          const targetCard = getUnitById(plan.targets?.[0]);
          const subs = plan.commandSubPlans || [];
          if (!targetCard || !subs.length) { score -= 50; return; }
          score += 18;
          subs.forEach(sp => {
            const m = getUnitById(sp.memberId);
            if (m && m.alive && actorIds.has(m.id)) evalOne(m, sp, true);
          });
          return;
        }
        if (sk.id === 'block') {
          score += enemyHasBurst && !actor.blockActive ? (actor.hp <= 15 ? 40 : 16) : 4;
          return;
        }
        if (sk.id === 'evade') {
          score += enemyHasBurst && !actor.tempDodge && !actor.mountedOnId ? (actor.hp <= 14 ? 44 : 18) : 3;
          return;
        }
        if (sk.id === 'wind_chaser') {
          const slower = enemies.some(e => getEffectiveSpd(e) < getEffectiveSpd(getHostCardUnit(actor) || actor));
          score += slower && actor.ap - spent >= 2 ? 22 : -15;
          return;
        }
        if (sk.id === 'charge') {
          score += actor.ap - spent === 1 && enemies.some(e => getEffectiveSpd(e) >= getEffectiveSpd(actor)) ? 20 : -5;
          return;
        }
        if (sk.id === 'guard') {
          const ally = getUnitById(plan.targets?.[0]);
          if (ally) {
            const gain = actor.atk * 2;
            const prev = shielded.get(ally.id) || 0;
            shielded.set(ally.id, prev + gain);
            score += gain * (ally.hp / ally.maxHp < 0.7 ? 2.4 : 1.5);
          }
          return;
        }
        if (sk.id === 'rally_all') {
          score += cards.length * 14;
          return;
        }
        if (sk.id === 'rally_single') {
          score += 24;
          return;
        }
        if (sk.healRatio) {
          const ally = getUnitById(plan.targets?.[0]);
          if (ally && ally.id !== actor.id) {
            const cost = calcScaledDamage(actor.maxHp, sk.selfCostRatio);
            const rawHeal = calcScaledDamage(actor.maxHp, sk.healRatio);
            const missing = Math.max(0, ally.maxHp - ally.hp - (healed.get(ally.id) || 0));
            const effHeal = Math.min(rawHeal, missing);
            healed.set(ally.id, (healed.get(ally.id) || 0) + effHeal);
            score += effHeal * 2.2 - cost * 1.1;
          }
          return;
        }
        if (sk.id === 'mini_lightning') {
          const e = getUnitById(plan.targets?.[0]);
          const backlashRisk = actor.hp <= 22 || enemies.length <= 3 ? 0.35 : 0.72;
          if (e && actor.hp >= 11 && (remHp.get(e.id) || 0) >= 14) {
            score += actor.atk * 4 * 0.67 * backlashRisk * 1.9;
          } else {
            score -= 12;
          }
          return;
        }

        const targets = (plan.targets || []).map(getUnitById).filter(Boolean);
        for (const e of targets) {
          const curHp = remHp.get(e.id);
          if (curHp === undefined || curHp <= 0) {
            score -= 18; // 鞭尸浪费惩罚
            continue;
          }
          const mult = sk.id === 'bloodthirst' && (e.hp < e.maxHp || curHp < e.hp + e.shield) ? sk.injuredMultiplier : (sk.multiplier || 1);
          let dmg = aiEstimateDamage(actor, e, mult, sk.attackDodge ?? 1, blkSet.has(e.id));
          if (actor.templateKey === 'mage_apprentice' && sk.isSkill) dmg *= 0.67;
          const dealt = Math.min(curHp, dmg);
          const newHp = curHp - dealt;
          remHp.set(e.id, newHp);
          if (e.blockActive) blkSet.add(e.id);
          score += dealt * 2.4;
          if (newHp <= 0) {
            const eThreat = [e, ...getAliveRiders(e)].reduce((s, m) => s + (m.confused ? 0 : m.atk * m.ap), 0);
            const actsAfter = getEffectiveSpd(e) <= getEffectiveSpd(getHostCardUnit(actor) || actor);
            score += 65 + eThreat * (actsAfter ? 3.5 : 1.5);
            if (sk.id === 'pursuit' && enemies.length >= 2) score += 38;
          }
          if (sk.id === 'taunt' && !e.holyProtectedThisRound && !tauntSet.has(e.id)) {
            tauntSet.add(e.id);
            const eDmg = [e, ...getAliveRiders(e)].reduce((s, m) => s + (m.confused ? 0 : m.atk * m.ap), 0);
            score += 18 + eDmg * 1.4;
          }
          if (sk.id === 'chaos_magic' && !e.holyProtectedThisRound && !e.confused && !ctrlSet.has(e.id)) {
            ctrlSet.add(e.id);
            score += 38 + e.atk * e.ap * 2.2;
          }
          if (sk.id === 'curse_magic' && !e.holyProtectedThisRound) {
            score += 14 + Math.min(4, enemies.length) * 3;
          }
          if (sk.id === 'magic_ball' && !e.holyProtectedThisRound) {
            score += 10;
          }
        }
      };

      sortedCards.forEach(c => members(c).forEach(m => {
        if (m.alive && plans[m.id]) evalOne(m, plans[m.id], false);
      }));
      return score;
    };

    const getCandidates = (actor) => {
      const cands = [];
      const host = getHostCardUnit(actor) || actor;
      for (const sk of UNIT_TEMPLATES[actor.templateKey].skills) {
        if (!canUseSkill(actor, sk)) continue;
        if (sk.id === 'command') continue; // 保持指挥结构由前序协调器负责，仅微调常规与攻防技能
        if (sk.targetType === 'self') {
          cands.push({ unitId: actor.id, skillId: sk.id, targets: [actor.id] });
        } else if (sk.targetType === 'enemy_multi_2') {
          const ids = getLegalTargetsForSkill(actor, sk, []);
          if (ids.length <= 2) {
            if (ids.length) cands.push({ unitId: actor.id, skillId: sk.id, targets: ids });
          } else {
            const top = ids.map(getUnitById).filter(Boolean).sort((a, c) => c.atk * c.ap - a.atk * a.ap).slice(0, 3);
            for (let i = 0; i < top.length; i++) {
              for (let j = i + 1; j < top.length; j++) {
                cands.push({ unitId: actor.id, skillId: sk.id, targets: [top[i].id, top[j].id] });
              }
            }
          }
        } else {
          const ids = getLegalTargetsForSkill(actor, sk, []);
          for (const tid of ids) {
            if (sk.targetType === 'ally_other' && tid === host.id) continue;
            cands.push({ unitId: actor.id, skillId: sk.id, targets: [tid] });
          }
        }
      }
      return cands;
    };

    let bestScore = evaluateJoint();
    for (let pass = 0; pass < 2; pass++) {
      let improved = false;
      for (const actor of allActors) {
        const curPlan = plans[actor.id];
        if (!curPlan) continue;
        if (curPlan.skillId === 'command' && Array.isArray(curPlan.commandSubPlans)) {
          for (let si = 0; si < curPlan.commandSubPlans.length; si++) {
            const sub = curPlan.commandSubPlans[si];
            const member = getUnitById(sub.memberId);
            if (!member || !member.alive || member.confused) continue;
            const subCands = getCandidates(member).filter(c => c.skillId !== 'command');
            let bestSub = sub;
            for (const cand of subCands) {
              curPlan.commandSubPlans[si] = { memberId: member.id, skillId: cand.skillId, targets: cand.targets };
              const sc = evaluateJoint();
              if (sc > bestScore + 0.01) {
                bestScore = sc;
                bestSub = curPlan.commandSubPlans[si];
                improved = true;
              }
            }
            curPlan.commandSubPlans[si] = bestSub;
          }
          continue;
        }
        const cands = getCandidates(actor);
        let bestPlan = curPlan;
        for (const cand of cands) {
          plans[actor.id] = cand;
          const sc = evaluateJoint();
          if (sc > bestScore + 0.01) {
            bestScore = sc;
            bestPlan = cand;
            improved = true;
          }
        }
        plans[actor.id] = bestPlan;
      }
      if (!improved) break;
    }
  }

  function generateAiPlans() {
    selectAiActions();
    const diff = getActiveAiDifficulty();
    coordinateAiPlans('red', diff);
    if (diff === 'master') optimizeMasterPlans('red');
  }

  function selectAiActions() {
    const b = state.battle;
    const aiActors = getRequiredPlanActors('red');
    const visibleEnemies = getVisibleAliveFieldUnits('blue');
    const enemies = visibleEnemies.length > 0 ? visibleEnemies : getAliveFieldUnits('blue');
    if (enemies.length === 0) return;

    const diff = getActiveAiDifficulty();
    generateAiSpellPlans(diff, enemies);

    if (diff === 'easy') {
      generateEasyAiPlans(aiActors, enemies);
      return;
    }
    if (diff === 'hard' || diff === 'master') {
      generateTacticalAiPlans(aiActors, enemies, diff === 'master');
      return;
    }

    // 标准 (normal) AI
    const shieldedThisPhase = new Set();
    const estDmg = {};

    aiActors.forEach((u) => {
      if (u.confused) {
        b.plans.red[u.id] = { unitId: u.id, skillId: 'confused_attack', targets: [] };
        return;
      }

      const basic = getSkillDef(u, 'basic_attack');
      const legalEnemies = getLegalTargetsForSkill(u, basic, []).map(getUnitById).filter(Boolean);
      if (legalEnemies.length === 0) return;

      const pickSmartEnemy = () =>
        [...legalEnemies].sort((a, c) => {
          const remA = a.hp + a.shield - (estDmg[a.id] || 0);
          const remC = c.hp + c.shield - (estDmg[c.id] || 0);
          if ((remA <= 0) !== (remC <= 0)) return remA <= 0 ? 1 : -1;
          return remA - remC;
        })[0];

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
            estDmg[lethal.id] = (estDmg[lethal.id] || 0) + u.atk * 3;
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
          estDmg[t.id] = (estDmg[t.id] || 0) + u.atk * 3;
          b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [t.id] };
          return;
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'shieldbearer') {
        const guard = getSkillDef(u, 'guard');
        const taunt = getSkillDef(u, 'taunt');
        const allies = getAliveFieldUnits('red');
        if (canUseSkill(u, guard) && b.stagnantRounds < 2) {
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
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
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
          estDmg[fast.id] = (estDmg[fast.id] || 0) + u.atk * 2;
          b.plans.red[u.id] = { unitId: u.id, skillId: 'magic_ball', targets: [fast.id] };
          return;
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'knight') {
        const wind = getSkillDef(u, 'wind_chaser');
        const pursuit = getSkillDef(u, 'pursuit');
        const slowerEnemies = legalEnemies.filter((e) => getEffectiveSpd(e) < getEffectiveSpd(u));
        if (canUseSkill(u, pursuit)) {
          const killable = legalEnemies.find((e) => aiEstimateDamage(u, e, 3.0, 1, false) >= e.hp + e.shield);
          if (killable) {
            estDmg[killable.id] = (estDmg[killable.id] || 0) + u.atk * 3;
            b.plans.red[u.id] = { unitId: u.id, skillId: 'pursuit', targets: [killable.id] };
            return;
          }
        }
        if (canUseSkill(u, wind) && !u.windChaserThisRound && u.ap >= 2 && slowerEnemies.length > 0) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'wind_chaser', targets: [u.id] };
          return;
        }
        if (canUseSkill(u, pursuit)) {
          const t = pickSmartEnemy();
          estDmg[t.id] = (estDmg[t.id] || 0) + u.atk * 3;
          b.plans.red[u.id] = { unitId: u.id, skillId: 'pursuit', targets: [t.id] };
          return;
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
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
          estDmg[target.id] = (estDmg[target.id] || 0) + u.atk * 2;
          b.plans.red[u.id] = { unitId: u.id, skillId: 'assassinate', targets: [target.id] };
          return;
        }
        const target = pickSmartEnemy();
        estDmg[target.id] = (estDmg[target.id] || 0) + u.atk;
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [target.id] };
        return;
      }

      if (u.templateKey === 'goblin_shaman') {
        const curse = getSkillDef(u, 'curse_magic');
        const chaos = getSkillDef(u, 'chaos_magic');
        if (canUseSkill(u, chaos) && battleRand() < 0.62) {
          const highThreat = [...legalEnemies]
            .filter((e) => !e.confused)
            .sort((a, c) => c.atk * Math.max(1, c.ap) - a.atk * Math.max(1, a.ap))[0];
          if (highThreat) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'chaos_magic', targets: [highThreat.id] };
            return;
          }
        }
        if (canUseSkill(u, curse)) {
          const tanky = [...legalEnemies].sort((a, c) => c.maxHp - a.maxHp)[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'curse_magic', targets: [tanky.id] };
          return;
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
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
            estDmg[t.id] = (estDmg[t.id] || 0) + calcScaledDamage(u.atk, t.hp < t.maxHp ? 2.5 : 1.5);
            b.plans.red[u.id] = { unitId: u.id, skillId: 'bloodthirst', targets: [t.id] };
            return;
          }
        }
        if (canUseSkill(u, charge) && !u.chargeNextRound && b.phase === 2 && battleRand() < 0.45) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'charge', targets: [u.id] };
          return;
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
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
          estDmg[t.id] = (estDmg[t.id] || 0) + u.atk * 3;
          b.plans.red[u.id] = { unitId: u.id, skillId: 'ogre_smash', targets: [t.id] };
          return;
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'flagbearer') {
        const cmd = getSkillDef(u, 'command');
        const rallyAll = getSkillDef(u, 'rally_all');
        const rallySingle = getSkillDef(u, 'rally_single');
        if (canUseSkill(u, cmd) && battleRand() < 0.65) {
          const cands = getCommandEligibleAllies(u).sort((a, c) => c.atk - a.atk);
          if (cands.length > 0) {
            b.plans.red[u.id] = {
              unitId: u.id,
              skillId: 'command',
              targets: [cands[0].id],
              commandSubPlans: buildAiCommandSubPlans(cands[0], legalEnemies, false)
            };
            return;
          }
        }
        if (canUseSkill(u, rallyAll) && getAliveUnits('red').length >= 2 && battleRand() < 0.55) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'rally_all', targets: [u.id] };
          return;
        }
        if (canUseSkill(u, rallySingle) && battleRand() < 0.7) {
          const allies = getAliveFieldUnits('red');
          const pick = [...allies].sort((a, c) => c.atk - a.atk)[0] || u;
          b.plans.red[u.id] = { unitId: u.id, skillId: 'rally_single', targets: [pick.id] };
          return;
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      if (u.templateKey === 'jungle_boar') {
        const heavyRoast = getSkillDef(u, 'roast_pork_heavy');
        const lightRoast = getSkillDef(u, 'roast_pork_light');
        const wounded = getAliveFieldUnits('red')
          .filter((a) => a.id !== u.id && a.hp < a.maxHp)
          .sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp);
        if (wounded.length > 0) {
          const targetAlly = wounded[0];
          if (canUseSkill(u, heavyRoast) && u.hp >= 22 && targetAlly.maxHp - targetAlly.hp >= 15) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'roast_pork_heavy', targets: [targetAlly.id] };
            return;
          }
          if (canUseSkill(u, lightRoast) && u.hp >= 15 && targetAlly.maxHp - targetAlly.hp >= 7) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'roast_pork_light', targets: [targetAlly.id] };
            return;
          }
        }
        const t = pickSmartEnemy();
        estDmg[t.id] = (estDmg[t.id] || 0) + u.atk;
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
      }
    });
  }

  // =========================================================
  // 9. 开牌冻结行动队列与结算引擎（根治 P0-03 骑手行动丢失 & P1-02 时间轴一致）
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
    b.skipCurrentPhaseAnim = false;
    b.selectedCardId = null;
    b.selectedActorId = null;
    b.pendingSkillId = null;
    b.pendingTargets = [];
    b.pendingSpellKey = null;

    ['blue', 'red'].forEach((side) => {
      Object.entries(b.plans[side]).forEach(([uid, plan]) => {
        if (plan.skillId !== 'confused_attack') {
          b.lastPhasePlans[side][uid] = clonePlan(plan);
        }
      });
    });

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

    // P0-03 & P1-02 & V1.0 核心：开牌瞬间冻结平铺的真实执行队列（包含场外法术 + 多骑手！）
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

    // 构建混合队列节点：角色卡片（含骑手）与场外法术同台按移速与先手排序
    const topItems = [];
    Array.from(activeCardIds).map(getUnitById).filter(Boolean).forEach((cardUnit) => {
      topItems.push({
        kind: 'card',
        cardUnit,
        side: cardUnit.side,
        spdSnap: getEffectiveSpd(cardUnit),
        isTauntPriority: isTauntPriorityCard(cardUnit),
        orderIndex: cardUnit.orderIndex
      });
    });

    ['blue', 'red'].forEach((side) => {
      Object.values(b.spellPlans[side] || {}).forEach((spPlan) => {
        const spDef = OFF_FIELD_SPELLS[spPlan.spellKey];
        if (!spDef || !b.spells[side].owned.includes(spPlan.spellKey) || b.spells[side].used[spPlan.spellKey]) return;
        topItems.push({
          kind: 'spell',
          spellPlan: spPlan,
          spellDef: spDef,
          side,
          spdSnap: spDef.spd,
          isTauntPriority: false,
          orderIndex: -10
        });
      });
    });

    const firstSide = b.tieFirstSide;
    topItems.sort((a, c) => {
      // 规则协调：嘲讽先制优先于普通单位攻击；但场外法术（如 速7 神圣护符 / 速5 隐形法术）与嘲讽（速4）按真实移速比较，使护符/隐形能按速先于嘲讽生效！
      const aSpecial = a.isTauntPriority || a.kind === 'spell';
      const cSpecial = c.isTauntPriority || c.kind === 'spell';
      if (a.isTauntPriority && c.kind === 'card' && !c.isTauntPriority) return -1;
      if (c.isTauntPriority && a.kind === 'card' && !a.isTauntPriority) return 1;
      if (aSpecial && cSpecial && a.spdSnap !== c.spdSnap) {
        return c.spdSnap - a.spdSnap;
      }
      if (a.spdSnap !== c.spdSnap) return c.spdSnap - a.spdSnap;
      if (a.side !== c.side) return a.side === firstSide ? -1 : 1;
      return a.orderIndex - c.orderIndex;
    });

    const mountOrder = getActiveSettings().mountOrder;
    const flatQueue = [];
    topItems.forEach((item) => {
      if (item.kind === 'spell') {
        flatQueue.push({
          kind: 'spell',
          spellKey: item.spellPlan.spellKey,
          targetId: item.spellPlan.targetId,
          side: item.side,
          spdSnap: item.spdSnap,
          isTauntPriority: false,
          status: 'pending'
        });
        return;
      }

      const cardUnit = item.cardUnit;
      const riders = getAliveRiders(cardUnit).filter((r) => Boolean(b.plans[cardUnit.side][r.id]));
      const mountPlanned = Boolean(b.plans[cardUnit.side][cardUnit.id]);
      const subActors = [];

      if (mountOrder === 'goblin_first') {
        riders.forEach((r) => subActors.push({ actor: r, isRider: true }));
        if (mountPlanned) subActors.push({ actor: cardUnit, isRider: false });
      } else {
        if (mountPlanned) subActors.push({ actor: cardUnit, isRider: false });
        riders.forEach((r) => subActors.push({ actor: r, isRider: true }));
      }

      subActors.forEach(({ actor, isRider }) => {
        const p = b.plans[actor.side][actor.id];
        flatQueue.push({
          kind: 'unit',
          actorId: actor.id,
          side: actor.side,
          spdSnap: item.spdSnap,
          isTauntPriority: !isRider && item.isTauntPriority,
          isRider,
          skillId: p.skillId,
          status: 'pending'
        });
      });
    });

    b.resolvedQueue = flatQueue;

    renderBattle();
    $('revealCallout').classList.remove('hidden');
    $('bannerText').textContent = '双方指令与场外法术已同步揭晓！顶部时间轴已切换为本轮真实执行队列。';

    const revealSummary = flatQueue
      .map((entry) => {
        if (entry.kind === 'spell') {
          const sp = OFF_FIELD_SPELLS[entry.spellKey];
          return `${entry.side === 'blue' ? '蓝' : '红'}·${sp.name}(法术速${entry.spdSnap})`;
        }
        const actor = getUnitById(entry.actorId);
        const sk = getSkillDef(actor, entry.skillId);
        const spdTag = entry.isTauntPriority ? '嘲讽先制' : `速${entry.spdSnap}`;
        return `${actor.name}(${spdTag}${entry.isRider ? '·骑手' : ''})→${sk.name}`;
      })
      .join(' ｜ ');
    addLog(`🃏 本轮开牌序：${revealSummary}`, 'system');
    await sleep(getAnimDelay(420));
    if (!isBattleValid(token)) return;

    for (let idx = 0; idx < flatQueue.length; idx++) {
      if (!isBattleValid(token)) return;
      const entry = flatQueue[idx];
      const stepLabel = `第 ${idx + 1} / ${flatQueue.length} 步`;

      // A. 场外法术结算
      if (entry.kind === 'spell') {
        entry.status = 'acting';
        const sp = OFF_FIELD_SPELLS[entry.spellKey];
        const target = getUnitById(entry.targetId);
        b.spells[entry.side].used[entry.spellKey] = true;
        b.totalActionsResolved += 1;
        b.actingUnitId = null;
        b.actingTargetIds = target && target.alive ? [target.id] : [];
        b.actingTargetKind = 'ally';

        setRevealDirection(entry.side, 'ally');
        $('revealStepTag').textContent = `${stepLabel} · 场外法术 速 ${entry.spdSnap}`;
        $('revealActor').textContent = `${sp.avatar} ${entry.side === 'blue' ? '蓝方' : '红方'} · ${sp.name}`;
        $('playbackStatus').textContent = `▶ ${stepLabel}：场外法术 · ${sp.name}`;

        if (!target || !target.alive) {
          entry.status = 'cancelled';
          $('revealDesc').textContent = `目标已阵亡，「${sp.name}」落空！`;
          addLog(`${sp.avatar} ${entry.side === 'blue' ? '蓝方' : '红方'} 施放「${sp.name}」，但目标已阵亡，法术落空。`, 'magic');
        } else if (entry.spellKey === 'holy_talisman') {
          target.holyProtectedThisRound = true;
          const comboNote = getAliveRiders(target).length > 0 ? '（对整个骑乘组合生效）' : '';
          $('revealDesc').textContent = `${target.shortName} 获得「神圣护符」庇护（本回合免疫新负面）`;
          addLog(
            `🧿 ${entry.side === 'blue' ? '蓝方' : '红方'} 发动场外法术「神圣护符」保护 ${target.name}${comboNote}！本回合内敌方无法再对其施加任何新的负面效果（不清除已有负面、不挡伤害）。`,
            entry.side
          );
          spawnFloatText(target.id, '🧿 神圣护符', 'buff');
          entry.status = 'done';
        } else if (entry.spellKey === 'invisibility_spell') {
          const aliveSameSide = getAliveFieldUnits(entry.side);
          if (aliveSameSide.length <= 1) {
            $('revealDesc').textContent = `${target.shortName} 是己方最后一个单位，隐形立即解除！`;
            addLog(
              `🌫️ ${entry.side === 'blue' ? '蓝方' : '红方'} 发动「隐形法术」，但 ${target.name} 已是己方最后一个单位，隐形立即解除。`,
              'magic'
            );
          } else {
            target.stealthed = true;
            const comboNote = getAliveRiders(target).length > 0 ? '（整个骑乘组合一同隐形）' : '';
            $('revealDesc').textContent = `${target.shortName} 进入永久隐形（剩最后 1 人时解除）`;
            addLog(
              `🌫️ ${entry.side === 'blue' ? '蓝方' : '红方'} 发动场外法术「隐形法术」，${target.name} 进入隐形状态${comboNote}！隐形期间无法被敌方主动选中，直至成为己方最后一个单位时解除。`,
              entry.side
            );
            spawnFloatText(target.id, '🌫️ 隐形!', 'magic');
          }
          refreshStealthStates();
          entry.status = 'done';
        }

        renderBattle();
        await waitResolutionStep(680, token, stepLabel);
        continue;
      }

      // B. 常规角色行动结算
      const actor = getUnitById(entry.actorId);
      const plan = b.plans[actor.side][actor.id];
      if (!actor || !plan) continue;
      const skill = getSkillDef(actor, plan.skillId);

      entry.status = 'acting';
      b.actingUnitId = actor.mountedOnId ? actor.mountedOnId : actor.id;
      b.actingTargetIds = [];
      b.actingTargetKind = null;

      const isTauntAct = skill.id === 'taunt' && !actor.confused;
      $('revealStepTag').textContent = isTauntAct
        ? `${stepLabel} · ⚡ 嘲讽先制`
        : `${stepLabel} · 移速 ${entry.spdSnap}`;
      $('revealActor').textContent = `${actor.avatar} ${actor.name}${actor.mountedOnId ? ' (骑乘)' : ''}`;
      $('playbackStatus').textContent = `▶ ${stepLabel}：${actor.name} · ${skill.name}`;

      if (!actor.alive) {
        entry.status = 'cancelled';
        setRevealDirection(actor.side, 'self');
        $('revealDesc').textContent = `已被先手击杀，原定「${skill.name}」中断作废！`;
        addLog(`☠️ ${actor.name} 已被先手击杀，原定指令「${skill.name}」无法执行！`, 'kill');
        renderBattle();
        await waitResolutionStep(620, token, stepLabel);
        continue;
      }

      if (actor.ap < (skill.apCost || 1)) {
        entry.status = 'cancelled';
        setRevealDirection(actor.side, 'self');
        $('revealDesc').textContent = `攻速不足，原定「${skill.name}」无法执行！`;
        addLog(`💤 ${actor.name} 剩余攻速不足，原定「${skill.name}」跳过。`, 'system');
        renderBattle();
        await waitResolutionStep(480, token, stepLabel);
        continue;
      }

      // 混乱拦截（V1.0 5.2：排除隐形的同阵营角色；无其他可见友军时打自己）
      if (actor.confused) {
        executeConfusedAttack(actor);
        entry.status = 'done';
        renderBattle();
        const winnerAfterChaos = checkVictory();
        if (winnerAfterChaos) {
          finishBattle(winnerAfterChaos);
          return;
        }
        await waitResolutionStep(720, token, stepLabel);
        continue;
      }

      await runActorSkillWithChecks(actor, skill, plan, token, false);
      if (!isBattleValid(token)) return;

      entry.status = 'done';
      renderBattle();
      const winner = checkVictory();
      if (winner) {
        finishBattle(winner);
        return;
      }
      await waitResolutionStep(740, token, stepLabel);
    }

    if (!isBattleValid(token)) return;
    b.actingUnitId = null;
    b.actingTargetIds = [];
    b.actingTargetKind = null;
    b.resolvedQueue = [];
    b.spellPlans = { blue: {}, red: {} };
    $('revealCallout').classList.add('hidden');

    // V1.0 3.5 旗手「全体助阵」：下一轮开始前为己方全体存活成员攻速 +1（即使原本已耗尽攻速也能开启下一轮！）
    ['blue', 'red'].forEach((side) => {
      const count = (b.nextPhaseRallyAllCount && b.nextPhaseRallyAllCount[side]) || 0;
      if (count > 0) {
        b.nextPhaseRallyAllCount[side] = 0;
        const aliveSide = getAliveUnits(side);
        aliveSide.forEach((u) => {
          u.ap += count;
          const vis = u.mountedOnId ? u.mountedOnId : u.id;
          spawnFloatText(vis, `+${count} 攻速`, 'buff');
        });
        if (aliveSide.length > 0) {
          addLog(
            `🚩 「全体助阵」生效！${side === 'blue' ? '蓝方' : '红方'}全体存活成员在下一轮获得攻速 +${count}！`,
            side
          );
        }
      }
    });

    renderBattle();

    if (getRequiredPlanActors().length > 0) {
      b.phase += 1;
      await beginPhase(token, true);
    } else {
      await finishRoundAndStartNext(token);
    }
  }

  function executeConfusedAttack(actor) {
    const b = state.battle;
    actor.confused = false;
    actor.ap = Math.max(0, actor.ap - 1);
    b.totalActionsResolved += 1;

    const ownCard = getHostCardUnit(actor);
    const visibleAllies = getVisibleAliveFieldUnits(actor.side);
    const allyPool = visibleAllies.length > 0 ? visibleAllies : ownCard && ownCard.alive ? [ownCard] : [];

    if (allyPool.length > 0) {
      const victim = allyPool[Math.floor(battleRand() * allyPool.length)];
      b.actingTargetIds = [victim.id];
      b.actingTargetKind = 'enemy';
      setRevealDirection(actor.side, 'friendly_fire');
      $('revealDesc').textContent = `处于「混乱」失控，被迫普攻可见友军 ${victim.shortName}！`;
      spawnFloatText(b.actingUnitId || ownCard.id, '🌀 混乱失控!', 'magic');
      addLog(
        `🌀 ${actor.name} 受「混乱魔法」影响无法执行原定行动，失控普攻${victim.id === ownCard?.id ? '自己' : `友军 ${victim.name}`}！`,
        'magic',
        '混乱随机池自动排除隐形友军；无其他可见友军时攻击自己'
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
  }

  async function runActorSkillWithChecks(actor, skill, plan, token, isCommandBonus = false) {
    const b = state.battle;
    const visualId = actor.mountedOnId ? actor.mountedOnId : actor.id;

    // 揭晓后也要复核，覆盖手动指令、指挥先行以及多个旗手的情况。
    if ((actor.usedSkillsThisRound[getSkillUsageKey(skill)] || 0) >= getSkillLimit(skill)) {
      addLog(actor.name + ' 的「' + skill.name + '」次数已用完，改为对原目标普攻。', actor.side);
      const target = getUnitById(plan.targets?.[0]);
      plan = { ...plan, targets: target && target.side !== actor.side ? [target.id] : [] };
      skill = getSkillDef(actor, 'basic_attack');
    }
    // 魔法学徒被动「不靠谱的魔法」
    let skipApCost = false;
    let skillFizzled = false;
    if (actor.templateKey === 'mage_apprentice' && skill.isSkill) {
      const roll = Math.floor(battleRand() * 3);
      if (roll === 0) {
        skipApCost = true;
        addLog(`✨ ${actor.name} 触发「不靠谱的魔法」→ 幸运节能！本次「${skill.name}」不消耗攻速！`, 'magic');
        spawnFloatText(visualId, '✨ 0攻速施法', 'magic');
      } else if (roll === 2) {
        skillFizzled = true;
        skipApCost = true;
        addLog(
          `💨 ${actor.name} 触发「不靠谱的魔法」→ 魔法哑火！「${skill.name}」失效并消耗本回合技能次数（不消耗攻速）！`,
          'magic'
        );
        setRevealDirection(actor.side, 'self');
        $('revealDesc').textContent = `「不靠谱的魔法」抽中哑火，「${skill.name}」失效（不耗攻速）！`;
        spawnFloatText(visualId, '💨 哑火(省攻速)', 'miss');
      } else {
        addLog(`🎲 ${actor.name} 触发「不靠谱的魔法」→ 正常施法。`, actor.side);
      }
    }

    if (!skipApCost) {
      actor.ap = Math.max(0, actor.ap - skill.apCost);
    }
    const usageKey = getSkillUsageKey(skill);
    actor.usedSkillsThisRound[usageKey] = (actor.usedSkillsThisRound[usageKey] || 0) + 1;
    b.totalActionsResolved += 1;

    if (skillFizzled) return;

    let targets = [...(plan.targets || [])];
    const redir = enforceTauntRedirect(actor, skill, targets);
    if (redir.redirected) {
      const oldNames = targets.map((id) => getUnitById(id)?.shortName || '?').join('、');
      targets = redir.targets;
      const newNames = targets.map((id) => getUnitById(id)?.shortName || '?').join('、');
      addLog(
        `💢 ${actor.name} 受【${redir.taunter.name}】嘲讽即刻生效影响，「${skill.name}」原定目标 ${oldNames} 已被强制改向为 ${newNames}！`,
        redir.taunter.side
      );
      spawnFloatText(visualId, '💢 嘲讽改向!', 'dmg');
    }

    // V1.0 隐形动态重判：若敌方目标在同轮先手进入隐形，排除隐形目标并重选其他可见敌方（若无则落空）
    if (skill.targetType === 'enemy_single' || skill.targetType === 'enemy_multi_2') {
      const enemySide = actor.side === 'blue' ? 'red' : 'blue';
      const visibleEnemies = getVisibleAliveFieldUnits(enemySide);
      const filtered = [];
      let stealthBlockedNames = [];
      targets.forEach((tid) => {
        const tu = getUnitById(tid);
        if (tu && tu.alive && isUnitStealthed(tu)) {
          stealthBlockedNames.push(tu.shortName);
        } else if (tu && tu.alive) {
          filtered.push(tid);
        }
      });

      if (stealthBlockedNames.length > 0) {
        if (skill.targetType === 'enemy_single') {
          const fallbackPool = visibleEnemies.filter((e) => !filtered.includes(e.id));
          if (fallbackPool.length > 0) {
            const alt = fallbackPool[Math.floor(battleRand() * fallbackPool.length)];
            targets = [alt.id];
            addLog(
              `🌫️ 原目标 ${stealthBlockedNames.join('、')} 已进入「隐形」无法锁定，${actor.name} 的「${skill.name}」改向随机攻击可见目标 ${alt.name}！`,
              'magic'
            );
          } else {
            targets = [];
            addLog(
              `🌫️ 原目标 ${stealthBlockedNames.join('、')} 已进入「隐形」且无其他可见敌方，${actor.name} 的「${skill.name}」落空！`,
              'magic'
            );
          }
        } else {
          // enemy_multi_2 (嘲讽)：只打剩余可见目标
          targets = filtered;
          addLog(
            `🌫️ ${stealthBlockedNames.join('、')} 处于「隐形」，无法被 ${actor.name} 的「${skill.name}」选中。`,
            'magic'
          );
        }
      }
    }

    b.actingTargetKind =
      skill.targetType === 'self'
        ? 'self'
        : skill.targetType.startsWith('ally')
          ? 'ally'
          : 'enemy';
    b.actingTargetIds = targets.map((tid) => {
      const tu = getUnitById(tid);
      return tu && tu.mountedOnId ? tu.mountedOnId : tid;
    });
    setRevealDirection(actor.side, b.actingTargetKind);

    await executeSingleAction(actor, skill, targets, token, plan, isCommandBonus);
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

  async function executeSingleAction(actor, skill, targetIds, token, planObj = null, isCommandBonus = false) {
    const logSide = actor.side;
    const visualId = actor.mountedOnId ? actor.mountedOnId : actor.id;

    // V1.0 旗手 · 一技能「全体助阵」
    if (skill.id === 'rally_all') {
      state.battle.nextPhaseRallyAllCount[actor.side] = (state.battle.nextPhaseRallyAllCount[actor.side] || 0) + 1;
      $('revealDesc').textContent = '发动「全体助阵」：下一轮全体己方成员攻速 +1！';
      addLog(
        `🚩 ${actor.name} 使用「${skill.name}」，下一轮己方全体存活成员将获得攻速 +1！`,
        logSide,
        '与「助阵·单体」共用本回合 1 次助阵机会'
      );
      spawnFloatText(visualId, '🚩 下轮全队+1攻速', 'buff');
      return;
    }

    // V1.0 旗手 · 一技能「单体助阵」
    if (skill.id === 'rally_single') {
      const target = getUnitById(targetIds[0]);
      if (!target || !target.alive) {
        $('revealDesc').textContent = '目标已阵亡，「单体助阵」落空。';
        addLog(`${actor.name} 使用「${skill.name}」，但目标已阵亡，技能落空。`, logSide);
        return;
      }
      const members = getComboMembers(target);
      members.forEach((m) => {
        m.ap += 1;
        m.rallySingleBuffs.push({ remainingRounds: 2 });
      });
      const comboNote = members.length > 1 ? `（骑乘组合 ${members.length} 名成员均生效）` : '';
      $('revealDesc').textContent = `为 ${target.shortName} 施加「单体助阵」（本回合及未来 2 回合攻速 +1）`;
      addLog(
        `🚩 ${actor.name} 使用「${skill.name}」，使 ${target.name}${comboNote} 立即攻速 +1，并在接下来 2 个回合开始时各额外 +1 攻速（旗手阵亡后仍保留）！`,
        logSide
      );
      spawnFloatText(target.id, '🚩 +1攻速(3回合)', 'buff');
      return;
    }

    // V1.0 旗手 · 二技能「指挥」（在旗手当前移速顺位立即执行目标的额外行动，不开启新轮次）
    if (skill.id === 'command') {
      const targetCard = getUnitById(targetIds[0]);
      if (!targetCard || !targetCard.alive) {
        $('revealDesc').textContent = '目标已阵亡，「指挥」落空。';
        addLog(`${actor.name} 使用「${skill.name}」，但目标已阵亡，技能落空。`, logSide);
        return;
      }
      const mountOrder = getActiveSettings().mountOrder;
      const riders = getAliveRiders(targetCard);
      const orderedMembers = mountOrder === 'goblin_first' ? [...riders, targetCard] : [targetCard, ...riders];
      const subPlanList = (planObj && planObj.commandSubPlans) || buildDefaultCommandSubPlans(targetCard);
      const subByMember = new Map(subPlanList.map((sp) => [sp.memberId, sp]));

      $('revealDesc').textContent = `挥旗「指挥」${targetCard.shortName} [指挥插入·耗1攻速] 在当前顺位立即额外行动！`;
      if (actor.side === 'blue' && targetCard.templateKey === 'knight') {
        state.battle.commandKnightTriggered = true;
        if (!state.battle.keyMoment) {
          state.battle.keyMoment = `第 ${state.battle.round} 回合，${actor.name}「指挥」让 ${targetCard.name} 提前插入行动（消耗 1 攻速）！`;
        }
      }
      addLog(
        `🚩 [指挥插入·耗1攻速] ${actor.name} 发动「${skill.name}」，号令 ${targetCard.name}${riders.length > 0 ? '（含骑手）' : ''}在当前轮旗手顺位立即额外行动一次！`,
        logSide,
        '不开启新轮次/新回合，目标另行支付 1 点攻速且受本回合技能次数与状态限制'
      );
      spawnFloatText(targetCard.id, '🚩 指挥再动!', 'buff');

      for (const m of orderedMembers) {
        if (!isBattleValid(token) || !m.alive || !subByMember.has(m.id)) continue;
        if (m.ap < 1) {
          addLog(`💤 ${m.name} 当前攻速不足，未能响应「指挥」的额外行动。`, 'system');
          continue;
        }
        state.battle.actingUnitId = m.mountedOnId ? m.mountedOnId : m.id;
        if (m.confused) {
          executeConfusedAttack(m);
          renderBattle();
          if (checkVictory()) return;
          await sleep(getAnimDelay(420));
          continue;
        }

        let sp = subByMember.get(m.id);
        let subSkill = sp ? getSkillDef(m, sp.skillId) : null;
        if (!subSkill || !canUseSkill(m, subSkill, { overrideMinAp: 1, forbidNestedCommand: true })) {
          subSkill = getSkillDef(m, 'basic_attack');
          const oldTarget = getUnitById(sp?.targets?.[0]);
          sp = { memberId: m.id, skillId: 'basic_attack', targets: oldTarget && oldTarget.side !== m.side ? [oldTarget.id] : [] };
        }
        if (!subSkill) continue;

        $('revealActor').textContent = `🚩 指挥额外行动 · ${m.avatar} ${m.name}`;
        await runActorSkillWithChecks(m, subSkill, sp, token, true);
        if (!isBattleValid(token)) return;
        renderBattle();
        if (checkVictory()) return;
        await sleep(getAnimDelay(420));
      }
      return;
    }

    // V1.0 丛林野猪 · 主动技能「炒猪排」（方式一 10%→20% / 方式二 20%→50%）
    if (skill.id === 'roast_pork_light' || skill.id === 'roast_pork_heavy') {
      const target = getUnitById(targetIds[0]);
      if (!target || !target.alive || target.id === actor.id) {
        $('revealDesc').textContent = '目标已阵亡，「炒猪排」落空。';
        addLog(`${actor.name} 使用「${skill.name}」，但目标已阵亡，技能落空。`, logSide);
        return;
      }
      const selfCost = calcScaledDamage(actor.maxHp, skill.selfCostRatio);
      const rawHeal = calcScaledDamage(actor.maxHp, skill.healRatio);
      if (actor.hp < selfCost) {
        $('revealDesc').textContent = `当前生命(${fmtNum(actor.hp)})不足以支付自损 ${fmtNum(selfCost)}，「炒猪排」无法发动！`;
        addLog(`🐗 ${actor.name} 当前生命不足以支付「${skill.name}」自损量(${fmtNum(selfCost)})，技能失效。`, logSide);
        return;
      }

      actor.hp = Math.max(0, Math.round((actor.hp - selfCost) * 10) / 10);
      if (state.battle && selfCost > 0) state.battle.hpLostThisRound = true;
      const missing = Math.max(0, Math.round((target.maxHp - target.hp) * 10) / 10);
      const actualHeal = Math.min(rawHeal, missing);
      target.hp = Math.round((target.hp + actualHeal) * 10) / 10;

      $('revealDesc').textContent = `自损 ${fmtNum(selfCost)} 生命，为 ${target.shortName} 回复 +${fmtNum(actualHeal)} 生命`;
      addLog(
        `🍖 ${actor.name} 发动「${skill.name}」，支付 ${fmtNum(selfCost)} 点当前生命（剩 ${fmtNum(actor.hp)}/${fmtNum(actor.maxHp)}），为 ${target.name} 回复 ${fmtNum(actualHeal)} 点生命（当前 ${fmtNum(target.hp)}/${fmtNum(target.maxHp)}）！`,
        logSide,
        `按野猪上限 ${fmtNum(actor.maxHp)} 计算：自损 ${Math.round(skill.selfCostRatio * 100)}%=${fmtNum(selfCost)}，理论回复 ${Math.round(skill.healRatio * 100)}%=${fmtNum(rawHeal)}（不超目标上限）`
      );
      spawnFloatText(actor.id, `-${fmtNum(selfCost)} 自损`, 'dmg');
      spawnFloatText(target.id, `+${fmtNum(actualHeal)} 生命`, 'buff');

      if (actor.hp <= 0) {
        handleUnitDeath(actor, null);
      }
      return;
    }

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
      $('revealDesc').textContent = '进入「躲闪」态（下一次受击闪避值 = 2）';
      addLog(
        `${actor.name} 使用「${skill.name}」，下一次受到攻击时闪避值提升为 2！`,
        logSide,
        '命中值 < 2 的攻击将被直接闪避；命中值 ≥ 2（如暗杀）可击穿'
      );
      spawnFloatText(visualId, '💨 闪避值 2', 'buff');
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
          extraTag: kAtk.windBonus ? '逐风+2基数' : ''
        });
        renderBattle();

        const killed = wasAlive && !currentTarget.alive;
        if (!killed || sIdx === stages.length - 1) break;

        // V1.0 3.4 & 6.3：每段之间重新判定隐形状态（若击杀使隐形敌成为最后一个单位则立即显形）
        refreshStealthStates();
        const nextEnemies = getVisibleAliveFieldUnits(enemySide);
        if (nextEnemies.length === 0) break;

        currentTarget = nextEnemies[Math.floor(battleRand() * nextEnemies.length)];
        addLog(
          `🐎 ${actor.name} 「追击」斩杀成功！触发下一段随机追击 → ${currentTarget.name}（${Math.round(stages[sIdx + 1].mult * 100)}%）！`,
          logSide
        );
        spawnFloatText(actor.id, `🐎 连斩 ${sIdx + 2}段!`, 'buff');
        await sleep(getAnimDelay(400));
      }
      return;
    }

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
        `命中判定：攻击命中值 ${attackDodge} < 目标闪避值 ${targetDodge}（躲闪态已消耗）`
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

    if (hasTenacity(target) && dmg > 0) {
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
      if (state.battle && hpLost > 0) {
        state.battle.hpLostThisRound = true;
      }
    } else {
      steps.push('生命 -0');
    }

    const totalEffective = Math.round((shieldLost + hpLost) * 10) / 10;
    if (attacker && !opts.isFriendlyFire) {
      attacker.stats.dmgDealt = Math.round((attacker.stats.dmgDealt + totalEffective) * 10) / 10;
    }

    const notes = [];
    const targetProtected = isEnemyAttack && isProtectedByHolyTalisman(target);
    if (opts.id === 'taunt' && target.hp > 0 && attacker) {
      if (targetProtected) {
        notes.push('🧿 神圣护符免疫「嘲讽」');
      } else if (isUnitStealthed(attacker)) {
        notes.push('🌫️ 隐形盾卫无法强锁嘲讽');
      } else {
        target.tauntedById = attacker.id;
        notes.push('被「嘲讽」锁定');
        if (state.battle && attacker.side === 'blue' && target.templateKey === 'knight') {
          state.battle.tauntKnightRedirected = true;
          if (!state.battle.keyMoment) {
            state.battle.keyMoment = `第 ${state.battle.round} 回合，${attacker.name} 先制「嘲讽」命中 ${target.name}，将其攻击目标改向盾卫！`;
          }
        }
      }
    }
    if (opts.id === 'magic_ball' && target.hp > 0) {
      if (targetProtected) {
        notes.push('🧿 神圣护符免疫移速 -2');
      } else {
        target.spdModThisRound -= 2;
        notes.push(`本回合移速-2（当前速 ${getEffectiveSpd(target)}）`);
      }
    }
    if (opts.id === 'curse_magic' && target.hp > 0 && attacker) {
      if (targetProtected) {
        notes.push('🧿 神圣护符免疫「诅咒魔法」');
      } else {
        target.curses.push({ remaining: 4, casterId: attacker.id });
        notes.push('施加「诅咒魔法」（本回合后续每次受击上限 -1，最多 -4）');
      }
    }
    if (opts.id === 'chaos_magic' && target.hp > 0) {
      if (targetProtected) {
        notes.push('🧿 神圣护符免疫「混乱魔法」');
      } else {
        target.confused = true;
        notes.push('陷入「混乱」（下次行动强制随机普攻可见友军含自身）');
      }
    }
    if (attacker && attacker.templateKey === 'goblin' && hpLost > 0 && !opts.isFriendlyFire) {
      if (targetProtected) {
        notes.push('🧿 神圣护符免疫「侵略」标记');
      } else {
        state.battle.aggressionRecords.push({
          goblinId: attacker.id,
          targetId: target.id
        });
        notes.push('触发「侵略」标记（下回合上限-2/+2）');
      }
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
      spawnFloatText(target.id, `-${fmtNum(hpLost)} 生命`, 'dmg');
    } else if (shieldLost > 0) {
      spawnFloatText(target.id, `-${fmtNum(shieldLost)} 盾`, 'shield');
    } else if (blockedAmt === 0) {
      spawnFloatText(target.id, '0 伤害', 'miss');
    }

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
      spawnFloatText(attacker.id, overflowShield > 0 && healAmt === 0 ? `+${fmtNum(overflowShield)} 溢盾` : '+2 孤勇', 'buff');
    }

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
    unit.holyProtectedThisRound = false;
    unit.stealthed = false;

    if (killer && killer.side !== unit.side) killer.stats.kills += 1;
    state.battle.fallenThisRound.push(unit.id);

    state.battle.units.forEach((u) => {
      if (u.tauntedById === unit.id) u.tauntedById = null;
    });

    addLog(`💀 ${unit.name} 生命归零，阵亡退场！`, 'kill');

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

    if (unit.riderIds && unit.riderIds.length > 0) {
      dismountRiders(unit);
    }

    refreshStealthStates();
    refreshLoneHeroStates();
  }

  // =========================================================
  // 10. 回合末结算（训练 + 吞食 + P0-01 疲劳防僵局）与新回合初结算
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
          spawnFloatText(u.id, '+1 攻击', 'buff');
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
              spawnFloatText(u.id, `+${swordsmenCount} 攻击`, 'buff');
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

    // P0-01：僵局与疲劳终局保障（防止双盾卫无限叠盾死锁）
    if (b.hpLostThisRound) {
      b.stagnantRounds = 0;
    } else {
      b.stagnantRounds += 1;
    }
    b.hpLostThisRound = false;

    if (b.stagnantRounds === STAGNANT_WARN_THRESHOLD && b.fatigueLevel === 0 && b.round < FATIGUE_START_ROUND) {
      addLog(
        `⚠️ 僵局预警：双方已连续 ${STAGNANT_WARN_THRESHOLD} 回合未产生生命损失！若下回合仍无破血，将提前触发真实疲劳扣血。`,
        'magic'
      );
    }

    if (b.round >= FATIGUE_START_ROUND || b.stagnantRounds >= STAGNANT_FATIGUE_THRESHOLD) {
      b.fatigueLevel += 1;
      const fatigueDmg = b.fatigueLevel * 2;
      const reason = b.round >= FATIGUE_START_ROUND ? `第 ${b.round} 回合终局疲劳` : `连续 ${b.stagnantRounds} 回合僵持`;
      addLog(
        `☠️ 疲劳第 ${b.fatigueLevel} 层生效（${reason}）：场上全体存活单位承受 ${fatigueDmg} 点真实生命扣除（无视护盾、坚韧与格挡）！`,
        'kill'
      );
      getAliveFieldUnits().forEach((u) => {
        u.hp = Math.max(0, Math.round((u.hp - fatigueDmg) * 10) / 10);
        triggerHitShake(u.id);
        spawnFloatText(u.id, `-${fatigueDmg} 疲劳`, 'dmg');
        if (u.hp <= 0) {
          handleUnitDeath(u, null);
        }
      });
      renderBattle();
      const fatigueWinner = checkVictory();
      if (fatigueWinner) {
        finishBattle(fatigueWinner);
        return;
      }
      await sleep(getAnimDelay(550));
      if (!isBattleValid(token)) return;
    }

    // 最大回合硬上限保障
    if (b.round >= MAX_ROUNDS) {
      const calcRatio = (side) => {
        const list = getAliveUnits(side);
        const hpSum = list.reduce((s, u) => s + u.hp, 0);
        const maxSum = list.reduce((s, u) => s + Math.max(1, u.maxHp), 0);
        return { ratio: maxSum > 0 ? hpSum / maxSum : 0, hpSum };
      };
      const bStat = calcRatio('blue');
      const rStat = calcRatio('red');
      let finalWinner = 'draw';
      if (Math.abs(bStat.ratio - rStat.ratio) > 1e-4) {
        finalWinner = bStat.ratio > rStat.ratio ? 'blue' : 'red';
      } else if (bStat.hpSum !== rStat.hpSum) {
        finalWinner = bStat.hpSum > rStat.hpSum ? 'blue' : 'red';
      }
      addLog(
        `⏳ 已达最大回合上限（${MAX_ROUNDS} 回合），按存活单位生命比例裁定胜负（蓝 ${Math.round(bStat.ratio * 100)}% vs 红 ${Math.round(rStat.ratio * 100)}%）！`,
        'system'
      );
      finishBattle(finalWinner, `达到 ${MAX_ROUNDS} 回合上限按剩余生命比例裁定`);
      return;
    }

    b.fallenThisRound = [];
    getAliveUnits().forEach((u) => {
      u.ap = u.maxAp;
      u.usedSkillsThisRound = {};
      u.tauntedById = null;
      u.spdModThisRound = 0;
      u.windChaserThisRound = false;
      u.holyProtectedThisRound = false;
      u.curses = [];

      // V1.0 3.5 旗手「单体助阵」跨回合持续生效（旗手阵亡仍保留）
      if (u.rallySingleBuffs && u.rallySingleBuffs.length > 0) {
        let bonusAp = 0;
        u.rallySingleBuffs.forEach((rb) => {
          if (rb.remainingRounds > 0) {
            bonusAp += 1;
            rb.remainingRounds -= 1;
          }
        });
        u.rallySingleBuffs = u.rallySingleBuffs.filter((rb) => rb.remainingRounds > 0);
        if (bonusAp > 0) {
          u.ap += bonusAp;
          addLog(`🚩 ${u.name} 持续享受「单体助阵」，本回合攻速 +${bonusAp}（当前 ${u.ap}）！`, u.side);
        }
      }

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
    await sleep(getAnimDelay(520));
    if (!isBattleValid(token)) return;

    const ended = await resolveRoundStartTriggers(token);
    if (ended || !isBattleValid(token)) return;

    await beginPhase(token, true);
  }

  async function resolveRoundStartTriggers(token) {
    if (!isBattleValid(token)) return true;
    const b = state.battle;

    // A. 哥布林魔法召唤
    const dueSummons = b.pendingSummons.filter((s) => s.summonRound === b.round);
    b.pendingSummons = b.pendingSummons.filter((s) => s.summonRound !== b.round);

    if (dueSummons.length > 0) {
      for (const sm of dueSummons) {
        b.summonCounter += 1;
        const newGoblin = createUnitInstance('goblin', sm.side, 90 + b.summonCounter, 2, `召唤${b.summonCounter}`);
        newGoblin.orderIndex = b.units.length;
        b.units.push(newGoblin);
        b.unitMap.set(newGoblin.id, newGoblin);
        addLog(
          `🔮 「哥布林魔法」召唤生效！${sm.side === 'blue' ? '蓝方' : '红方'}获得全新单位【${newGoblin.name}】（15 生命 / 2 攻击 / 4 攻速 / 6 移速）！`,
          sm.side
        );
      }
      refreshPhaseInspireSnapshot();
      refreshLoneHeroStates();
      renderBattle();
      await sleep(getAnimDelay(460));
      if (!isBattleValid(token)) return true;
    }

    // B. 魔法学徒「小闪电」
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
          // V1.0 3.3 & 5.2：反噬需重新随机选人时，随机池排除隐形角色
          const visibleOwn = getVisibleAliveFieldUnits(lt.casterSide);
          const ownPool = visibleOwn.length > 0 ? visibleOwn : getAliveFieldUnits(lt.casterSide);
          if (ownPool.length === 0) continue;
          finalTarget = ownPool[Math.floor(battleRand() * ownPool.length)];
          addLog(
            `⚠️ 「小闪电」反噬触发！因施法者或原目标提前阵亡，雷电失控劈向可见己方 ${finalTarget.name}！`,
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
          if (!backlash && isProtectedByHolyTalisman(finalTarget)) {
            addLog(`🧿 ${finalTarget.name} 受「神圣护符」庇护，免疫了小闪电的攻速 -2 麻痹效果！`, finalTarget.side);
          } else {
            const beforeAp = finalTarget.ap;
            finalTarget.ap = Math.max(0, finalTarget.ap - 2);
            addLog(
              `⚡ ${finalTarget.name} 被小闪电麻痹，本回合攻速 -2（${beforeAp} → ${finalTarget.ap}）！`,
              'magic'
            );
            spawnFloatText(finalTarget.id, '-2 攻速', 'magic');
          }
        }

        renderBattle();
        const winner = checkVictory();
        if (winner) {
          finishBattle(winner);
          return true;
        }
        await waitResolutionStep(740, token, '回合初小闪电');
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
      await sleep(getAnimDelay(500));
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

  function finishBattle(winner, extraReason = '') {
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
      `${state.mode === 'pve' ? `挑战难度：${diffInfo.label} · ` : ''}${extraReason ? `${extraReason} · ` : ''}历经 ${b.round} 个回合（第 ${b.phase} 轮）· 共结算 ${b.totalActionsResolved} 次行动 · 种子 #${b.seedLabel}。`;

    const statsEl = $('victoryStats');
    statsEl.innerHTML = '';
    const unitSummaries = b.units.map((u) => ({
      id: u.id,
      name: u.name,
      shortName: u.shortName,
      side: u.side,
      avatar: u.avatar,
      templateKey: u.templateKey,
      alive: Boolean(u.alive),
      dmgDealt: Math.round((u.stats.dmgDealt || 0) * 10) / 10,
      dmgBlocked: Math.round((u.stats.dmgBlocked || 0) * 10) / 10,
      kills: Number(u.stats.kills) || 0
    }));
    const sideStats = {
      blue: { dmgDealt: 0, kills: 0, survivors: 0, totalUnits: 0 },
      red: { dmgDealt: 0, kills: 0, survivors: 0, totalUnits: 0 }
    };
    unitSummaries.forEach((u) => {
      if (u.side !== 'blue' && u.side !== 'red') return;
      sideStats[u.side].dmgDealt = Math.round((sideStats[u.side].dmgDealt + u.dmgDealt) * 10) / 10;
      sideStats[u.side].kills += u.kills;
      sideStats[u.side].totalUnits += 1;
      if (u.alive) sideStats[u.side].survivors += 1;
    });
    const sortedByMvp = [...unitSummaries].sort((a, z) => (z.dmgDealt + z.kills * 15) - (a.dmgDealt + a.kills * 15));
    const mvpUnit = sortedByMvp[0] || null;
    const scenario = b.scenario || null;
    if (mvpUnit) {
      const mvpRow = document.createElement('div');
      mvpRow.className = 'victory-mvp-row';
      mvpRow.innerHTML = `<strong>🏅 本场 MVP：${mvpUnit.avatar} ${mvpUnit.name}</strong>（输出 ${fmtNum(mvpUnit.dmgDealt)} · 击杀 ${mvpUnit.kills}）`;
      statsEl.appendChild(mvpRow);
    }
    if (b.keyMoment) {
      const kmRow = document.createElement('div');
      kmRow.className = 'victory-key-moment';
      kmRow.innerHTML = `⚡ <strong>关键转折</strong>：${b.keyMoment}`;
      statsEl.appendChild(kmRow);
    }
    if (scenario?.campaignLevel === 1 && winner !== 'blue') {
      const topRed = sortedByMvp.find((u) => u.side === 'red');
      const coach = document.createElement('div');
      coach.className = 'victory-coach-box';
      const demoHtml = Array.isArray(scenario.demoSteps) && scenario.demoSteps.length > 0
        ? `<details style="margin-top:6px"><summary style="cursor:pointer;color:#f7d780">📖 查看首回合破局示范</summary><ul style="margin:6px 0 0;padding-left:18px;font-size:12px">${scenario.demoSteps.map((s) => `<li>${s}</li>`).join('')}</ul></details>`
        : '';
      coach.innerHTML = `
        <strong>💡 失败复盘与提示</strong>：${topRed ? `敌方 <strong>${topRed.name}</strong> 本局打出了 <strong>${fmtNum(topRed.dmgDealt)}</strong> 点输出。` : ''}建议先让盾卫用「嘲讽」拉住集火、下轮用「守卫」叠盾自保，剑士优先重击集火红方骑士。
        ${demoHtml}
      `;
      statsEl.appendChild(coach);
    }
    if (scenario?.campaignLevel === 2 && winner === 'blue') {
      const optRow = document.createElement('div');
      optRow.className = 'victory-key-moment';
      optRow.innerHTML = b.commandKnightTriggered
        ? '⭐ <strong>可选挑战达成</strong>：已用旗手「指挥」让骑士提前行动！'
        : '☆ <strong>可选挑战未触发</strong>：下次可尝试用旗手「指挥」让骑士提前插队出手。';
      statsEl.appendChild(optRow);
    }
    unitSummaries.forEach((u) => {
      const row = document.createElement('div');
      row.innerHTML = `<strong>${u.name}</strong>：输出 ${fmtNum(u.dmgDealt)} / 减伤 ${fmtNum(u.dmgBlocked)} / 击杀 ${u.kills}`;
      statsEl.appendChild(row);
    });

    const summary = {
      mode: scenario?.campaignLevel ? 'campaign' : 'arena',
      matchId: b.matchId,
      gameMode: state.mode,
      campaignLevel: scenario?.campaignLevel || null,
      campaignTitle: scenario?.title || null,
      winner,
      victoryReason: extraReason || (winner === 'draw' ? '双方全灭' : '全歼敌方阵容'),
      rounds: b.round,
      phase: b.phase,
      totalActionsResolved: b.totalActionsResolved,
      seed: Number(parseInt(b.seedLabel, 16)) || 0,
      seedLabel: b.seedLabel,
      difficulty: b.aiDifficulty || 'normal',
      keyMoment: b.keyMoment || null,
      optionalCompleted: scenario?.campaignLevel === 1
        ? Boolean(b.tauntKnightRedirected)
        : scenario?.campaignLevel === 2
          ? Boolean(b.commandKnightTriggered)
          : false,
      sideStats,
      mvpUnit,
      units: sortedByMvp
    };
    state.lastMatchSummary = summary;

    addLog(`🏁 战斗结束：${titleMap[winner]}`, 'system');
    if (!b.recordedResult) {
      b.recordedResult = true;
      if (typeof window !== 'undefined' && window.DemoShell && typeof window.DemoShell.onArenaMatchFinished === 'function') {
        window.DemoShell.onArenaMatchFinished(summary, scenario);
      }
    }
    openModalWithFocus($('victoryModal'), $('btnRematch'));
  }

  // =========================================================
  // 11. 增量 DOM 渲染与精确时间轴（P1-02 / P1-06 / P2-01 / P1-14）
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
      ft.style.top = `${6 + existingCount * 20}px`;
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
          <div class="unit-name"></div>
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
    const { b, planningSide, pendingSkill, pendingSpellKey, legalTargetIds } = ctx;
    const riders = getAliveRiders(u);
    const hasAliveRider = riders.length > 0;
    const canUnitOrRiderAct = u.ap > 0 || riders.some((r) => r.ap > 0);
    const isStealthed = isUnitStealthed(u);
    const isHoly = isProtectedByHolyTalisman(u);

    card.classList.toggle('dead', !u.alive);
    card.classList.toggle('exhausted', u.alive && !canUnitOrRiderAct);
    card.classList.toggle('selected', b.selectedCardId === u.id);
    card.classList.toggle('acting-now', b.actingUnitId === u.id);
    card.classList.toggle('stealthed', isStealthed);
    card.classList.toggle('holy-protected', isHoly);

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
    if (pendingSpellKey && u.alive) {
      if (legalTargetIds.includes(u.id)) {
        isTargetAlly = true;
      } else if (u.side === planningSide) {
        isForbidden = true;
      }
    } else if (pendingSkill && u.alive) {
      if (b.pendingTargets.includes(u.id)) {
        isPicked = true;
      } else if (legalTargetIds.includes(u.id)) {
        if (pendingSkill.targetType.startsWith('ally')) isTargetAlly = true;
        else isTargetEnemy = true;
      } else if (
        (pendingSkill.targetType.startsWith('enemy') && u.side !== planningSide) ||
        (pendingSkill.targetType.startsWith('ally') && u.side === planningSide)
      ) {
        isForbidden = true;
      }
    }
    card.classList.toggle('target-picked', isPicked);
    card.classList.toggle('targetable-enemy', isTargetEnemy);
    card.classList.toggle('targetable-ally', isTargetAlly);
    card.classList.toggle('target-forbidden', isForbidden);

    // P1-14：仅允许当前真正可点击交互的卡片进入键盘焦点序
    const isClickable =
      u.alive &&
      Boolean(planningSide) &&
      (pendingSpellKey
        ? legalTargetIds.includes(u.id) || (u.side === planningSide && canUnitOrRiderAct)
        : pendingSkill
          ? legalTargetIds.includes(u.id) || (u.side === planningSide && canUnitOrRiderAct && !pendingSkill.targetType.startsWith('ally'))
          : u.side === planningSide && canUnitOrRiderAct);
    card.setAttribute('tabindex', isClickable ? '0' : '-1');
    card.setAttribute('aria-disabled', isClickable ? 'false' : 'true');

    const avatarEl = card.querySelector('.unit-avatar');
    if (typeof window !== 'undefined' && window.GameAssets?.renderPortraitHtml) {
      const desiredHtml = window.GameAssets.renderPortraitHtml(u.templateKey, {
        size: 'md',
        fallback: u.avatar,
        faction: u.side === 'red' ? 'goblin' : 'human'
      });
      if (avatarEl._lastHtml !== desiredHtml) {
        avatarEl.innerHTML = desiredHtml;
        avatarEl._lastHtml = desiredHtml;
      }
    } else {
      avatarEl.textContent = u.avatar;
    }
    const mountTag = hasAliveRider
      ? u.templateKey === 'jungle_boar'
        ? ` · ${riders.length}骑猪车`
        : ' · 狼骑'
      : '';
    card.querySelector('.unit-name').textContent = `${u.name}${mountTag}`;

    const apEl = card.querySelector('.ap-pips');
    const pipMax = Math.max(u.maxAp, u.ap);
    apEl.title = `剩余行动点(攻速) ${u.ap}/${u.maxAp}`;
    let pipsHtml = '';
    for (let i = 0; i < pipMax; i++) {
      pipsHtml += `<span class="ap-pip ${i < u.ap ? 'filled' : ''}"></span>`;
    }
    pipsHtml += `<span class="ap-count">${u.ap}/${u.maxAp}</span>`;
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

    // 精简属性条（去除已在顶栏展示的重复攻速数字）
    const effSpd = getEffectiveSpd(u);
    const effDodge = getEffectiveDodge(u);
    const spdClass = effSpd > u.spd ? 'buffed' : effSpd < u.spd ? 'debuffed' : '';
    const statsHtml = `
      <span class="stat-chip">⚔️ 攻 <strong>${fmtNum(u.atk)}</strong></span>
      <span class="stat-chip ${spdClass}">💨 速 <strong>${effSpd}</strong></span>
      ${effDodge > 0 ? `<span class="stat-chip buffed">🪶 闪避 <strong>${effDodge}</strong></span>` : ''}
    `;
    const statsEl = card.querySelector('.stats-strip');
    if (statsEl._lastHtml !== statsHtml) {
      statsEl.innerHTML = statsHtml;
      statsEl._lastHtml = statsHtml;
    }

    const riderBox = card.querySelector('.rider-box');
    if (hasAliveRider) {
      const rHtml = riders
        .map((rider) => {
          const rRightBadge =
            rider.templateKey === 'goblin'
              ? `<span class="status-badge passive">🩸 侵略 +${rider.aggressionStacks}</span>`
              : `<span class="status-badge passive">${rider.avatar} 骑手</span>`;
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%;">
              <div>
                <div class="rider-title">${rider.avatar} 骑手：${rider.shortName}</div>
                <div class="rider-meta">❤️${fmtNum(rider.hp)}/${fmtNum(rider.maxHp)} · ⚔️${fmtNum(rider.atk)} · ⚡${rider.ap}/${rider.maxAp}</div>
              </div>
              ${rRightBadge}
            </div>
          `;
        })
        .join('');
      riderBox.classList.remove('hidden');
      riderBox.style.flexDirection = riders.length > 1 ? 'column' : 'row';
      if (riderBox._lastHtml !== rHtml) {
        riderBox.innerHTML = rHtml;
        riderBox._lastHtml = rHtml;
      }
    } else {
      riderBox.classList.add('hidden');
    }

    // 状态标签（含 V1.0 护符、隐形、鼓舞、单体助阵、野猪坚韧）
    const badges = [];
    if (!u.alive) {
      badges.push(`<span class="status-badge dead-tag">${u.devoured ? '🍖 已被吞食' : '☠️ 已阵亡'}</span>`);
    } else {
      if (isHoly) badges.push('<span class="status-badge holy">🧿 神圣护符(免负面)</span>');
      if (isStealthed) badges.push('<span class="status-badge stealth">🌫️ 隐形中</span>');
      const inspireBonus = getInspireBonusForUnit(u);
      if (inspireBonus > 0) badges.push(`<span class="status-badge inspire">🚩 鼓舞 速+${inspireBonus}</span>`);
      if (u.rallySingleBuffs && u.rallySingleBuffs.length > 0) {
        const maxRem = Math.max(...u.rallySingleBuffs.map((rb) => rb.remainingRounds));
        badges.push(`<span class="status-badge inspire">🎺 助阵+1攻速(余${maxRem}回)</span>`);
      }
      if (u.loneHeroActive) badges.push('<span class="status-badge lone-hero">🔥 孤勇 (+1全能/回2)</span>');
      if (u.windChaserThisRound) badges.push('<span class="status-badge charge">🌪️ 逐风 (+2基数)</span>');
      if (u.blockActive) badges.push(`<span class="status-badge block">🛡️ 格挡 (-${fmtNum(u.atk * 3)})</span>`);
      if (u.tempDodge >= 2) badges.push('<span class="status-badge dodge">💨 躲闪 (闪避2)</span>');
      const taunter = getActiveTaunter(u);
      if (taunter) badges.push(`<span class="status-badge taunt">💢 嘲讽→${taunter.shortName}</span>`);
      if (u.confused) badges.push('<span class="status-badge chaos">🌀 混乱中</span>');
      if (u.curses.length > 0) {
        const layers = u.curses.length;
        const totalRem = u.curses.reduce((s, c) => s + c.remaining, 0);
        badges.push(
          `<span class="status-badge curse">☠️ 诅咒 ×${layers}（受击-${layers}上限 · 余${totalRem}）</span>`
        );
      }
      if (u.goblinMarkList.length > 0) badges.push(`<span class="status-badge goblin-mark">🔮 标记(${u.goblinMarkList.length})</span>`);
      if (u.spdModThisRound < 0) badges.push(`<span class="status-badge debuff">❄️ 速${u.spdModThisRound}</span>`);
      if (u.spdMultThisRound > 1) badges.push('<span class="status-badge charge">💨 冲锋150%</span>');
      if (u.chargeNextRound) badges.push('<span class="status-badge charge">⚡ 下回冲锋</span>');
      const incomingLt = b.pendingLightnings.filter((l) => l.targetId === u.id);
      if (incomingLt.length > 0) badges.push(`<span class="status-badge lightning">⚡ 雷击(${incomingLt.length})</span>`);

      if (u.templateKey === 'swordsman' && u.trainingStacks > 0) {
        badges.push(`<span class="status-badge passive">🔥 训练+${u.trainingStacks}</span>`);
      } else if (hasTenacity(u)) {
        badges.push('<span class="status-badge passive">💎 坚韧-1</span>');
      } else if (u.templateKey === 'flagbearer') {
        badges.push('<span class="status-badge passive">🚩 鼓舞光环</span>');
      } else if (u.templateKey === 'goblin' && u.aggressionStacks > 0) {
        badges.push(`<span class="status-badge passive">🩸 侵略+${u.aggressionStacks}</span>`);
      } else if (u.templateKey === 'ogre' && u.devourStacks > 0) {
        badges.push(`<span class="status-badge passive">🍖 吞食+${u.devourStacks}</span>`);
      }
    }
    const tagsHtml = badges.join('');
    const tagsEl = card.querySelector('.status-tags');
    if (tagsEl._lastHtml !== tagsHtml) {
      tagsEl.innerHTML = tagsHtml;
      tagsEl._lastHtml = tagsHtml;
    }

    // 意图标签（P1-01：明确区分编辑中 / 已确认 / 待分配）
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
      const actorsForCard = [u, ...riders];
      let allPlanned = true;
      let isEditingThisCard = false;

      actorsForCard.forEach((act) => {
        if (act.ap <= 0 && b.stage !== 'resolving') {
          lines.push(`<div class="intent-line"><span>${act.avatar} ${act.shortName}</span><span>💤 攻速耗尽</span></div>`);
          return;
        }
        if (b.pendingSkillId && b.selectedActorId === act.id) {
          isEditingThisCard = true;
          const editSk = getSkillDef(act, b.pendingSkillId);
          lines.push(
            `<div class="intent-line"><span>✏️ 编辑中：${editSk.name}</span><span>请选择目标…</span></div>`
          );
          return;
        }
        const plan = b.plans[act.side][act.id];
        if (plan) {
          if (plan.skillId === 'confused_attack') {
            lines.push(`<div class="intent-line"><span>🌀 ${hasAliveRider ? act.avatar + ' ' : ''}混乱失控</span><span>→ 随机可见友军</span></div>`);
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

      intentEl.className = `intent-pill ${isEditingThisCard ? 'editing' : allPlanned ? 'planned' : ''}`;
      const h = lines.join('');
      if (intentEl._lastHtml !== h) {
        intentEl.innerHTML = h;
        intentEl._lastHtml = h;
      }
    } else {
      intentEl.className = 'intent-pill secret';
      const h = '<div class="intent-line"><span>🔒 敌方意图保密（开牌揭晓）</span></div>';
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
    const showFatigueWarn = b && (b.fatigueLevel > 0 || b.stagnantRounds >= STAGNANT_WARN_THRESHOLD || b.round >= FATIGUE_START_ROUND);
    if (!b || (b.pendingLightnings.length === 0 && b.pendingSummons.length === 0 && !showFatigueWarn)) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    list.innerHTML = '';

    if (showFatigueWarn) {
      const nextDmg = (b.fatigueLevel + 1) * 2;
      const chip = document.createElement('span');
      chip.className = 'delayed-chip backlash';
      chip.textContent =
        b.fatigueLevel > 0 || b.round >= FATIGUE_START_ROUND
          ? `☠️ 回合末真实疲劳：全体 -${nextDmg} 生命（无视护盾/坚韧）`
          : `⚠️ 连续 ${b.stagnantRounds} 回合无破血：再僵持将触发真实疲劳扣血`;
      list.appendChild(chip);
    }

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

    if (b.fatigueLevel > 0) {
      $('fatiguePill').classList.remove('hidden');
      $('fatigueValue').textContent = `${b.fatigueLevel}层 (-${b.fatigueLevel * 2})`;
    } else {
      $('fatiguePill').classList.add('hidden');
    }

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
    const pendingSpellKey = planningSide ? b.pendingSpellKey : null;
    if (planningSide && pendingSpellKey) {
      legalTargetIds = getLegalTargetsForSpell(planningSide, pendingSpellKey);
    } else if (planningSide && b.selectedActorId && b.pendingSkillId) {
      const actor = getUnitById(b.selectedActorId);
      pendingSkill = getSkillDef(actor, b.pendingSkillId);
      legalTargetIds = getLegalTargetsForSkill(actor, pendingSkill, b.pendingTargets);
    }

    if (b.stage === 'planning_blue' || b.stage === 'planning_red') {
      const sideText = planningSide === 'blue' ? '蓝方' : '红方';
      if (pendingSpellKey) {
        const sp = OFF_FIELD_SPELLS[pendingSpellKey];
        $('bannerText').textContent = `✨ 为场外法术「${sp.name}」（法术速 ${sp.spd}，不耗攻速）点击一名己方单位释放！`;
      } else if (pendingSkill) {
        const actor = getUnitById(b.selectedActorId);
        const taunter = actor.mountedOnId ? null : getActiveTaunter(actor);
        if (pendingSkill.targetType === 'enemy_multi_2') {
          const visibleCnt = getVisibleAliveFieldUnits(actor.side === 'blue' ? 'red' : 'blue').length || getAliveFieldUnits(actor.side === 'blue' ? 'red' : 'blue').length;
          const maxNeed = Math.min(2, visibleCnt);
          const tauntHint = taunter ? `（已被 ${taunter.shortName} 嘲讽，目标中必须包含该盾卫！）` : '';
          $('bannerText').textContent =
            `为 ${actor.name} 的「${pendingSkill.name}」选择可见目标（已选 ${b.pendingTargets.length}/${maxNeed}）${tauntHint}`;
        } else if (pendingSkill.targetType === 'ally_single') {
          $('bannerText').textContent = `为 ${actor.name} 的「${pendingSkill.name}」点击一名己方目标（含自身）。`;
        } else if (pendingSkill.targetType === 'ally_other') {
          $('bannerText').textContent = `为 ${actor.name} 的「${pendingSkill.name}」点击一名己方队友（不可选自身）。`;
        } else if (pendingSkill.targetType === 'ally_other_command') {
          $('bannerText').textContent = `为 ${actor.name} 的「${pendingSkill.name}」点击一名有余攻速(≥2)的己方队友，并安排额外行动。`;
        } else {
          const tauntHint = taunter ? `（已被 ${taunter.shortName} 嘲讽，只能锁定该盾卫）` : '';
          $('bannerText').textContent = `为 ${actor.name} 的「${pendingSkill.name}」点击一名可见敌方目标${tauntHint}。`;
        }
      } else {
        $('bannerText').textContent = `${sideText}暗选阶段：请分配指令（1-4 选技能 / Q·E 切角色 / Ctrl+Enter 锁定），确认后同步开牌！`;
      }
    }

    const ctx = { b, planningSide, pendingSkill, pendingSpellKey, legalTargetIds };
    syncFactionUnitCards($('blueUnits'), getFieldUnits('blue'), ctx);
    syncFactionUnitCards($('redUnits'), getFieldUnits('red'), ctx);

    renderCommandDock();
  }

  // P1-02 & V1.0：暗选显示基础移速序；开牌后严格渲染冻结后的真实执行队列（含场外法术/先制/多骑手）
  function renderTimeline() {
    const b = state.battle;
    const track = $('timelineTrack');
    const label = $('timelineLabel');
    track.innerHTML = '';

    if (b.stage === 'resolving' && b.resolvedQueue && b.resolvedQueue.length > 0) {
      label.textContent = '本轮真实执行序';
      b.resolvedQueue.forEach((entry, idx) => {
        const node = document.createElement('div');
        const cls = ['timeline-node', entry.side];
        if (entry.kind === 'spell') cls.push('spell');
        if (entry.isTauntPriority) cls.push('priority');
        if (entry.status === 'acting') cls.push('acting');
        else if (entry.status === 'done') cls.push('done');
        else if (entry.status === 'cancelled') cls.push('cancelled');
        node.className = cls.join(' ');

        const stateMark =
          entry.status === 'acting' ? '▶' : entry.status === 'done' ? '✓' : entry.status === 'cancelled' ? '☠' : `${idx + 1}.`;

        if (entry.kind === 'spell') {
          const sp = OFF_FIELD_SPELLS[entry.spellKey];
          node.innerHTML = `
            <span>${stateMark} ${sp.avatar} ${entry.side === 'blue' ? '蓝' : '红'}·${sp.name}</span>
            <span class="timeline-spd">法速${entry.spdSnap}</span>
          `;
          track.appendChild(node);
          return;
        }

        const actor = getUnitById(entry.actorId);
        if (!actor) return;
        const spdLabel = entry.isTauntPriority ? '⚡先制' : `速${entry.spdSnap}`;
        node.innerHTML = `
          <span>${stateMark} ${actor.avatar} ${actor.name}</span>
          <span class="timeline-spd">${spdLabel}</span>
        `;
        track.appendChild(node);
      });
      return;
    }

    label.textContent = '基础移速序(先制/法术可提前)';
    const sorted = getSortedTurnOrder(getAliveFieldUnits());
    sorted.forEach((u) => {
      const riders = getAliveRiders(u);
      const canAct = u.ap > 0 || riders.some((r) => r.ap > 0);
      const node = document.createElement('div');
      const cls = ['timeline-node', u.side];
      if (!canAct) cls.push('exhausted');
      node.className = cls.join(' ');
      const riderAvatars = riders.map((r) => r.avatar).join('');
      node.innerHTML = `
        <span>${u.avatar}${riderAvatars} ${u.name}</span>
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
    const spellDock = $('spellDockBar');
    const playbackBar = $('playbackBar');
    const dockRight = $('dockRightPlanning');

    if (!side) {
      brief.classList.add('hidden');
      mountTabs.classList.add('hidden');
      if (spellDock) spellDock.classList.add('hidden');
      deck.classList.add('hidden');
      dockRight.classList.add('hidden');
      playbackBar.classList.remove('hidden');
      $('btnSkipPhaseAnim').disabled = b.stage !== 'resolving';
      return;
    }

    brief.classList.remove('hidden');
    deck.classList.remove('hidden');
    dockRight.classList.remove('hidden');
    playbackBar.classList.add('hidden');

    // 渲染己方场外法术快捷槽
    if (spellDock) {
      const owned = (b.spells && b.spells[side]?.owned) || [];
      if (owned.length === 0) {
        spellDock.classList.add('hidden');
      } else {
        spellDock.classList.remove('hidden');
        spellDock.innerHTML = '<span class="spell-dock-title">✨ 场外法术（不耗攻速）：</span>';
        owned.forEach((spKey) => {
          const sp = OFF_FIELD_SPELLS[spKey];
          if (!sp) return;
          const isUsed = Boolean(b.spells[side].used[spKey]);
          const planned = b.spellPlans[side][spKey];
          const isPending = b.pendingSpellKey === spKey;
          const legal = getLegalTargetsForSpell(side, spKey);

          const sBtn = document.createElement('button');
          sBtn.type = 'button';
          sBtn.className = `spell-dock-btn ${isUsed ? 'used' : isPending ? 'active' : planned ? 'planned' : ''}`;
          sBtn.disabled = isUsed || (!planned && legal.length === 0);
          sBtn.title = sp.desc;
          if (isUsed) {
            sBtn.textContent = `${sp.avatar} ${sp.name}（已用）`;
          } else if (isPending) {
            sBtn.textContent = `${sp.avatar} ${sp.name} · 请点选己方目标…`;
          } else if (planned) {
            const tName = getUnitById(planned.targetId)?.shortName || '?';
            sBtn.textContent = `${sp.avatar} ${sp.name} → ${tName} ✓（点击取消）`;
          } else if (legal.length === 0) {
            sBtn.textContent = `${sp.avatar} ${sp.name}（仅剩 1 人不可隐形）`;
          } else {
            sBtn.textContent = `${sp.avatar} ${sp.name}（速${sp.spd}）`;
          }
          sBtn.addEventListener('click', () => selectSpellForPlanning(spKey));
          spellDock.appendChild(sBtn);
        });
      }
    }

    const required = getRequiredPlanActors(side);
    const plannedCount = required.filter((u) => Boolean(b.plans[side][u.id])).length;
    const isEditingTarget = Boolean(b.pendingSkillId || b.pendingSpellKey);

    $('readySummary').innerHTML = isEditingTarget
      ? '<span style="color:#fde68a">✏️ 请先选定目标或取消选招</span>'
      : `${side === 'blue' ? '蓝方' : '红方'}已就绪：<strong>${plannedCount} / ${required.length}</strong>`;

    const hasUndo = b.planUndoStack.some((h) => h.side === side);
    const hasPrev = Object.keys(b.lastPhasePlans[side] || {}).length > 0 && plannedCount < required.length;

    $('btnCancelPending').classList.toggle('hidden', !isEditingTarget);
    $('btnAutoFill').disabled = isEditingTarget;
    $('btnClearPlans').disabled = !hasUndo && plannedCount === 0 && Object.keys(b.spellPlans[side] || {}).length === 0;
    $('btnUndoPlan').disabled = !hasUndo;
    $('btnRepeatLast').disabled = !hasPrev || isEditingTarget;
    // P1-01：存在待选目标时严格禁止锁定，防止提交旧指令
    $('btnCommitPhase').disabled = isEditingTarget || plannedCount < required.length;
    $('btnCommitPhase').textContent =
      state.mode === 'pvp' && side === 'blue' && getRequiredPlanActors('red').length > 0
        ? '🔒 锁定蓝方暗牌 → 交由红方'
        : '🔒 锁定指令并开牌';

    const cardUnit = getUnitById(b.selectedCardId);
    const actor = getUnitById(b.selectedActorId);
    if (!actor || actor.side !== side || actor.ap <= 0) {
      brief.innerHTML =
        '<div class="brief-title">请选择一名有剩余攻速的己方角色</div><div class="brief-sub">点击己方卡片或按 Q / E 切换编排对象。</div>';
      mountTabs.classList.add('hidden');
      deck.innerHTML = '';
      return;
    }

    const cardRiders = cardUnit ? getAliveRiders(cardUnit) : [];
    if (cardUnit && cardRiders.length > 0) {
      mountTabs.classList.remove('hidden');
      mountTabs.innerHTML = '';
      [cardUnit, ...cardRiders].forEach((sub) => {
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
          b.pendingSpellKey = null;
          renderBattle();
        });
        mountTabs.appendChild(tBtn);
      });
    } else {
      mountTabs.classList.add('hidden');
    }

    const taunter = actor.mountedOnId ? null : getActiveTaunter(actor);
    const speedDisplay = actor.mountedOnId
      ? getEffectiveSpd(getUnitById(actor.mountedOnId))
      : getEffectiveSpd(actor);

    brief.innerHTML = `
      <div class="brief-title">${actor.avatar} 编排「${actor.name}${actor.mountedOnId ? ' (骑乘)' : ''}」（剩 ${actor.ap} 攻速 · 移速 ${speedDisplay}）</div>
      <div class="brief-sub">${
        actor.confused
          ? '🌀 当前处于【混乱】状态：本轮已自动锁定为随机普攻可见友军（含自身）！'
          : taunter
            ? `⚠️ 已被【${taunter.name}】嘲讽：单体攻击必须锁定该盾卫，群体攻击必须包含该盾卫！`
            : actor.templateKey === 'mage_apprentice'
              ? '提示：普攻稳定；技能触发「不靠谱的魔法」(1/3省攻速 / 1/3正常 / 1/3失效不耗攻速)。'
              : actor.templateKey === 'flagbearer'
                ? '提示：全体/单体助阵每回合共用 1 次；指挥需选攻速 ≥2 的己方在当前顺位再动。'
                : actor.templateKey === 'jungle_boar'
                  ? '提示：炒猪排两种方式每回合共用 1 次，需当前生命足够支付自损且不可选自身。'
                  : '按 1-4 选招 · Q/E 切角色 · Ctrl+Enter 锁定 · Esc 取消选招。'
      }</div>
    `;

    deck.innerHTML = '';
    const tpl = UNIT_TEMPLATES[actor.templateKey];
    tpl.skills.forEach((skill, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const usageKey = getSkillUsageKey(skill);
      const used = actor.usedSkillsThisRound[usageKey] || 0;
      const limit = getSkillLimit(skill);
      const usable = canUseSkill(actor, skill);
      const currentPlan = b.plans[side][actor.id];
      const isSelected =
        b.pendingSkillId === skill.id || (!b.pendingSkillId && currentPlan?.skillId === skill.id);

      btn.className = `skill-btn ${isSelected ? 'active' : ''}`;
      btn.disabled = !usable;
      btn.title = skill.shortDesc(actor);

      const limitText = actor.confused
        ? '混乱禁用'
        : actor.mountedOnId && skill.id === 'evade'
          ? '骑乘禁用'
          : limit >= 99 || limit === Infinity
            ? '无上限'
            : `${Math.max(0, limit - used)}/${limit}次`;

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
  // 12. 退出战局、无冲突快捷键、弹窗焦点陷阱与事件绑定
  // =========================================================
  function resetToDraftImmediate() {
    cancelAllPendingWaiters();
    if (state.battle) {
      state.battle.cancelled = true;
    }
    state.screen = 'draft';
    state.battle = null;
    state.pvpDraftStep = 'blue';
    clearArenaScenario();
    if (typeof window !== 'undefined' && window.DemoAudio) {
      window.DemoAudio.setBgmTheme?.('title');
      window.DemoShell?.updateAudioUi?.();
    }
    $('blueUnits').innerHTML = '';
    $('redUnits').innerHTML = '';
    $('battleStage').classList.add('hidden');
    $('timelineBar').classList.add('hidden');
    $('victoryModal').classList.add('hidden');
    $('pvpCurtain').classList.add('hidden');
    $('mountModal').classList.add('hidden');
    $('commandModal').classList.add('hidden');
    $('markModal').classList.add('hidden');
    $('devourModal').classList.add('hidden');
    $('revealCallout').classList.add('hidden');
    $('draftPanel').classList.remove('hidden');
    renderDraft();
    window.scrollTo?.({ top: 0 });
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

  function getActiveOpenModal() {
    const ids = ['confirmModal', 'commandModal', 'settingsModal', 'guideModal', 'mountModal', 'markModal', 'devourModal', 'pvpCurtain', 'victoryModal'];
    for (const id of ids) {
      const el = $(id);
      if (el && !el.classList.contains('hidden')) return el;
    }
    return null;
  }

  function handleGlobalKeydown(e) {
    const openModal = getActiveOpenModal();

    // P1-14：弹窗焦点陷阱（Tab 仅在打开的弹窗内部循环，绝不跑进背景按钮）
    if (openModal && e.key === 'Tab') {
      const focusables = Array.from(
        openModal.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled), [tabindex="0"]')
      ).filter((el) => !el.classList.contains('hidden'));
      if (focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if (e.key === 'Escape') {
      if (!$('confirmModal').classList.contains('hidden')) {
        $('btnConfirmCancel').click();
        return;
      }
      if (!$('settingsModal').classList.contains('hidden')) {
        closeModalRestoreFocus($('settingsModal'));
        return;
      }
      if (!$('guideModal').classList.contains('hidden')) {
        closeModalRestoreFocus($('guideModal'));
        return;
      }
      if (!$('commandModal').classList.contains('hidden')) {
        $('btnCommandCancel').click();
        return;
      }
      if (state.battle && (state.battle.pendingSkillId || state.battle.pendingSpellKey)) {
        cancelPendingSkill();
        return;
      }
    }

    if (openModal) return;

    // 步进模式 Enter 推进下一步
    if (e.key === 'Enter' && stepResolveFn) {
      e.preventDefault();
      stepResolveFn();
      return;
    }

    const side = getCurrentPlanningSide();
    if (state.screen !== 'battle' || !side || !state.battle) return;

    const tag = (e.target && e.target.tagName) || '';
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;

    // 1 / 2 / 3 / 4 / 5 选技能
    if (['1', '2', '3', '4', '5'].includes(e.key)) {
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

    // P1-14：改用 Q / E 切换己方角色，保留标准 Tab 焦点导航
    if (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E') {
      const actors = getRequiredPlanActors(side);
      if (actors.length <= 1) return;
      e.preventDefault();
      const idx = actors.findIndex((a) => a.id === state.battle.selectedActorId);
      const dir = e.key === 'q' || e.key === 'Q' ? -1 : 1;
      const next = actors[(idx + dir + actors.length) % actors.length];
      state.battle.selectedActorId = next.id;
      state.battle.selectedCardId = next.mountedOnId ? next.mountedOnId : next.id;
      state.battle.pendingSkillId = null;
      state.battle.pendingTargets = [];
      renderBattle();
      return;
    }

    // P1-14：使用 Ctrl+Enter 提交整轮指令，避免在角色卡上按 Enter 误提交
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !state.battle.pendingSkillId && !$('btnCommitPhase').disabled) {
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
        state.pvpDraftStep = 'blue';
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
      state.pvpDraftStep = 'blue';
      renderDraft();
    });

    $('btnPvpBackBlue').addEventListener('click', () => {
      state.pvpDraftStep = 'blue';
      renderDraft();
    });

    $('btnClearBlue').addEventListener('click', () => {
      state.draft.blue = [];
      state.draftSpells.blue = [];
      renderDraft();
    });
    $('btnClearRed').addEventListener('click', () => {
      state.draft.red = [];
      state.draftSpells.red = [];
      renderDraft();
    });
    $('btnRandomBlue').addEventListener('click', () => randomizeDraftSide('blue'));
    $('btnRandomRed').addEventListener('click', () => randomizeDraftSide('red'));
    $('btnAutoTrimDraft').addEventListener('click', autoTrimDraftToBudget);

    // P0-02：预设需要更高费用时弹确认框，不再静默覆写持久化费用上限
    document.querySelectorAll('.chip-btn[data-preset]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const p = PRESETS[btn.dataset.preset];
        if (!p) return;
        const neededCost = Math.max(
          p.blue.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0) +
            (p.blueSpells || []).reduce((s, k) => s + (OFF_FIELD_SPELLS[k]?.cost || 0), 0),
          p.red.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0) +
            (p.redSpells || []).reduce((s, k) => s + (OFF_FIELD_SPELLS[k]?.cost || 0), 0)
        );
        if (neededCost > state.settings.maxCost) {
          const validTiers = [12, 16, 18, 20, 24];
          const targetTier = validTiers.find((v) => v >= neededCost) || 24;
          const ok = await showConfirmModal(
            '预设需要更高费用上限',
            `该预设需要 ${neededCost} 费（当前上限 ${state.settings.maxCost} 费）。是否将费用上限提升至 ${targetTier} 费并应用该预设？`
          );
          if (!ok) return;
          state.settings.maxCost = targetTier;
          savePersistedSettings(state.settings);
          $('optMaxCost').value = String(targetTier);
        }
        state.draft.blue = [...p.blue];
        state.draft.red = [...p.red];
        state.draftSpells.blue = [...(p.blueSpells || [])];
        state.draftSpells.red = [...(p.redSpells || [])];
        renderDraft();
      });
    });

    $('btnStartBattle').addEventListener('click', () => {
      void handleStartOrNextDraftStep().catch(console.error);
    });
    $('btnCancelPending').addEventListener('click', cancelPendingSkill);
    $('btnRepeatLast').addEventListener('click', repeatLastPhasePlans);
    $('btnUndoPlan').addEventListener('click', undoLastPlan);
    $('btnAutoFill').addEventListener('click', autoFillBasicAttacks);
    $('btnClearPlans').addEventListener('click', clearCurrentSidePlans);
    $('btnCommitPhase').addEventListener('click', () => {
      void handleCommitSide().catch(console.error);
    });

    // P1-03：取消勾选逐条步进时，若正处于暂停态立即自动恢复播放
    $('chkStepMode').addEventListener('change', () => {
      if (!$('chkStepMode').checked && stepResolveFn) {
        stepResolveFn();
      }
    });

    $('btnSkipPhaseAnim').addEventListener('click', () => {
      if (!state.battle || state.battle.stage !== 'resolving') return;
      state.battle.skipCurrentPhaseAnim = true;
      if (stepResolveFn) stepResolveFn();
    });

    $('btnRestartDraft').addEventListener('click', () => {
      void requestBackToDraft().catch(console.error);
    });
    $('btnBackToDraft').addEventListener('click', resetToDraftImmediate);
    $('btnRematch').addEventListener('click', () => {
      void startBattle().catch(console.error);
    });

    // 桌面与移动端均支持折叠日志栏释放战场空间
    $('btnToggleLogCollapse').addEventListener('click', () => {
      const panel = $('logPanel');
      const collapsed = panel.classList.toggle('collapsed');
      $('mainLayout').classList.toggle('log-collapsed', collapsed);
      $('btnToggleLogCollapse').textContent = collapsed ? '展开' : '折叠';
    });

    $('btnToggleSettings').addEventListener('click', () => {
      syncSettingsFormFromState();
      $('settingsSnapshotNotice').classList.toggle('hidden', state.screen !== 'battle');
      openModalWithFocus($('settingsModal'), $('optRounding'));
    });
    $('btnToggleGuide').addEventListener('click', () => {
      openModalWithFocus($('guideModal'));
    });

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
      closeModalRestoreFocus($('settingsModal'));
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModalRestoreFocus($(btn.dataset.close));
      });
    });

    ['settingsModal', 'guideModal'].forEach((modalId) => {
      $(modalId).addEventListener('click', (e) => {
        if (e.target === $(modalId)) {
          closeModalRestoreFocus($(modalId));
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

  function clearArenaScenario() {
    if (state.savedMaxCostBeforeScenario !== null) {
      state.settings.maxCost = state.savedMaxCostBeforeScenario;
      state.savedMaxCostBeforeScenario = null;
    }
    state.activeScenario = null;
    state.pendingSeedOverride = null;
    const banner = $('arenaCampaignBanner');
    if (banner) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
    }
  }

  function renderArenaCampaignBanner(cfg) {
    const banner = $('arenaCampaignBanner');
    if (!banner) return;
    if (!cfg) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }
    banner.classList.remove('hidden');
    banner.innerHTML = `
      <div class="campaign-banner-info">
        <strong>📖 ${cfg.title || '教学战役'}</strong>
        <span>${cfg.objective || ''}</span>
        ${cfg.hint ? `<small>💡 ${cfg.hint}</small>` : ''}
      </div>
      <div class="campaign-banner-actions">
        <button type="button" class="btn btn-outline btn-xs" id="btnArenaCampaignRestart">↺ 重开本关</button>
        <button type="button" class="btn btn-ghost btn-xs" id="btnArenaCampaignTitle">🏠 返回主菜单</button>
      </div>
    `;
    const restartBtn = $('btnArenaCampaignRestart');
    if (restartBtn) {
      restartBtn.onclick = () => {
        void launchArenaScenario(cfg).catch(console.error);
      };
    }
    const titleBtn = $('btnArenaCampaignTitle');
    if (titleBtn) {
      titleBtn.onclick = () => {
        if (typeof window !== 'undefined' && window.DemoShell?.openTitleScreen) {
          window.DemoShell.openTitleScreen();
        }
      };
    }
  }

  async function launchArenaScenario(cfg = {}) {
    if (!cfg || !Array.isArray(cfg.blueUnits) || !Array.isArray(cfg.redUnits)) return false;
    state.mode = cfg.mode || 'pve';
    state.aiDifficulty = cfg.difficulty || 'easy';
    state.draft.blue = [...cfg.blueUnits];
    state.draft.red = [...cfg.redUnits];
    state.draftSpells.blue = [...(cfg.blueSpells || [])];
    state.draftSpells.red = [...(cfg.redSpells || [])];
    state.activeScenario = { ...cfg };
    state.pendingSeedOverride = cfg.seed !== undefined && cfg.seed !== null ? cfg.seed : null;

    const neededCost = Math.max(
      state.draft.blue.reduce((s, k) => s + (UNIT_TEMPLATES[k]?.cost || 0), 0) +
        state.draftSpells.blue.reduce((s, k) => s + (OFF_FIELD_SPELLS[k]?.cost || 0), 0),
      state.draft.red.reduce((s, k) => s + (UNIT_TEMPLATES[k]?.cost || 0), 0) +
        state.draftSpells.red.reduce((s, k) => s + (OFF_FIELD_SPELLS[k]?.cost || 0), 0)
    );
    if (neededCost > state.settings.maxCost) {
      if (state.savedMaxCostBeforeScenario === null) {
        state.savedMaxCostBeforeScenario = state.settings.maxCost;
      }
      state.settings.maxCost = neededCost;
    }

    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
    document.querySelectorAll('.diff-btn').forEach((b) => b.classList.toggle('active', b.dataset.diff === state.aiDifficulty));
    renderArenaCampaignBanner(cfg);
    renderDraft();
    await startBattle();
    return true;
  }

  function applyCustomDeckToArena(side, units = [], spells = []) {
    const targetSide = side === 'red' ? 'red' : 'blue';
    state.draft[targetSide] = units.filter((k) => Boolean(UNIT_TEMPLATES[k]));
    state.draftSpells[targetSide] = spells.filter((sk) => Boolean(OFF_FIELD_SPELLS[sk]));
    renderDraft();
  }

  if (typeof window !== 'undefined') {
    window.ArenaController = {
      launchScenario: launchArenaScenario,
      applyCustomDeck: applyCustomDeckToArena,
      getCurrentDraft: (side = 'blue') => ({
        units: [...(state.draft[side === 'red' ? 'red' : 'blue'] || [])],
        spells: [...(state.draftSpells[side === 'red' ? 'red' : 'blue'] || [])]
      }),
      clearScenario: clearArenaScenario,
      resetToDraft: resetToDraftImmediate,
      getActiveScenario: () => (state.battle && state.battle.scenario) || state.activeScenario || null,
      hasActiveBattle: () => Boolean(state.screen === 'battle' && state.battle && state.battle.stage !== 'finished'),
      getLastSummary: () => state.lastMatchSummary,
      isFinished: () => Boolean(state.battle && state.battle.stage === 'finished')
    };
  }

  bindEvents();
  renderDraft();
})();
