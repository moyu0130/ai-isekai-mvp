/**
 * 《AI 异世界》单一权威数据与纯函数内核（V1.0 原数值）
 * 兼容浏览器全局变量（window.GameTemplates）与 Node.js（module.exports）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.GameTemplates = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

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

  function isMountTemplate(templateKey) {
    return templateKey === 'wolf' || templateKey === 'jungle_boar';
  }

  function getMountCapacity(templateKey) {
    if (templateKey === 'wolf') return 1;
    if (templateKey === 'jungle_boar') return 2;
    return 0;
  }

  function getSkillUsageKey(skill) {
    if (!skill) return '';
    return skill.usageGroup || skill.id;
  }

  function calcScaledDamage(val, mult, rounding = 'ceil') {
    const raw = val * mult;
    if (rounding === 'floor') return Math.floor(raw);
    if (rounding === 'exact') return Math.round(raw * 10) / 10;
    return Math.ceil(raw);
  }

  return {
    SPELLS,
    UNIT_TEMPLATES,
    isMountTemplate,
    getMountCapacity,
    getSkillUsageKey,
    calcScaledDamage
  };
});
