(() => {
  'use strict';

  // =========================================================
  // 1. 全 6 角色模板定义（严格基于更新后的《基础设定 v0.1》）
  // =========================================================
  const UNIT_TEMPLATES = {
    swordsman: {
      key: 'swordsman',
      name: '剑士',
      factionTag: '人类阵营',
      factionKey: 'human',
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
      cost: 4,
      avatar: '🪄',
      maxHp: 20,
      atk: 4,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '不靠谱的魔法',
      passiveDesc: '使用技能时 1/3 不耗攻速、1/3 正常、1/3 失效且照常消耗攻速与次数',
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

    goblin: {
      key: 'goblin',
      name: '哥布林',
      factionTag: '哥布林阵营',
      factionKey: 'goblin',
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

    wolf: {
      key: 'wolf',
      name: '座狼',
      factionTag: '哥布林阵营',
      factionKey: 'goblin',
      cost: 3,
      avatar: '🐺',
      maxHp: 20,
      atk: 3,
      maxAp: 2,
      spd: 6,
      dodge: 0,
      passiveName: '骑乘',
      passiveDesc: '第一回合可选一名哥布林合体（哥布林攻速降为2且禁躲闪，伤害/负面全由座狼承担）',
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
    faction_war: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice'],
      red: ['goblin', 'wolf', 'ogre']
    },
    wolf_raid: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice'],
      red: ['goblin', 'goblin', 'wolf', 'wolf']
    },
    ogre_boss: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice'],
      red: ['ogre', 'goblin', 'wolf']
    },
    classic: {
      blue: ['swordsman', 'shieldbearer'],
      red: ['swordsman', 'shieldbearer']
    }
  };

  // =========================================================
  // 2. 全局状态
  // =========================================================
  const state = {
    screen: 'draft',
    mode: 'pve',
    settings: {
      rounding: 'ceil',
      tieBreaker: 'alternate',
      tauntLimit: 1,
      trainingScope: 'self',
      mountOrder: 'wolf_first',
      maxCost: 12
    },
    draft: {
      blue: ['swordsman', 'shieldbearer', 'mage_apprentice'],
      red: ['goblin', 'wolf', 'ogre']
    },
    battle: null
  };

  // =========================================================
  // 3. 工具函数与数值规则
  // =========================================================
  const $ = (id) => document.getElementById(id);

  function fmtNum(val) {
    if (Number.isInteger(val)) return String(val);
    return String(Math.round(val * 10) / 10);
  }

  function calcScaledDamage(atk, multiplier) {
    const raw = atk * multiplier;
    if (state.settings.rounding === 'ceil') return Math.ceil(raw);
    if (state.settings.rounding === 'floor') return Math.floor(raw);
    return Math.round(raw * 10) / 10;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function getAnimDelay(baseMs) {
    return $('chkFastAnim').checked ? Math.round(baseMs * 0.35) : baseMs;
  }

  function getSkillLimit(skill) {
    if (skill.id === 'taunt' || skill.id === 'charge') return state.settings.tauntLimit;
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

  // 在场上可见且可作为独立目标的单位（不含骑乘在座狼背上的哥布林）
  function getFieldUnits(side = null) {
    if (!state.battle) return [];
    return state.battle.units.filter((u) => u.mountedOnId === null && (!side || u.side === side));
  }

  function getAliveFieldUnits(side = null) {
    return getFieldUnits(side).filter((u) => u.alive);
  }

  // 返回本轮仍需分配指令的行动者列表（包含独立单位和骑乘中的座狼与哥布林）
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

  // 返回本轮仍有行动能力的场上主卡片单位
  function getActiveFieldUnits(side = null) {
    return getAliveFieldUnits(side).filter((u) => {
      if (u.ap > 0) return true;
      if (u.riderId) {
        const rider = getUnitById(u.riderId);
        return Boolean(rider && rider.alive && rider.ap > 0);
      }
      return false;
    });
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
    return UNIT_TEMPLATES[unit.templateKey].skills.find((s) => s.id === skillId);
  }

  function canUseSkill(unit, skill) {
    if (!unit.alive || unit.ap < skill.apCost) return false;
    // 骑乘状态下的哥布林无法使用「躲闪」
    if (unit.mountedOnId && skill.id === 'evade') return false;
    const used = unit.usedSkillsThisRound[skill.id] || 0;
    const limit = getSkillLimit(skill);
    if (used >= limit) return false;
    return true;
  }

  /**
   * 生命上限变更规则（v0.1 规则 9-10）
   * 提升时当前生命同量增加；下降时超过新上限则截断，否则不变；上限归零则死亡。
   */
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

  // =========================================================
  // 4. 日志系统
  // =========================================================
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
    list.scrollTop = list.scrollHeight;
  }

  // =========================================================
  // 5. 选人界面逻辑 (Draft)
  // =========================================================
  function calcSideCost(side) {
    return state.draft[side].reduce((sum, key) => sum + UNIT_TEMPLATES[key].cost, 0);
  }

  function renderDraft() {
    $('blueMaxCost').textContent = state.settings.maxCost;
    $('redMaxCost').textContent = state.settings.maxCost;
    $('redSideRole').textContent = state.mode === 'pve' ? 'AI 对手' : '玩家二';

    ['blue', 'red'].forEach((side) => {
      const cost = calcSideCost(side);
      $(`${side}Cost`).textContent = cost;

      const poolEl = $(`${side}Pool`);
      poolEl.innerHTML = '';

      const groups = [
        { key: 'human', label: '🏰 人类阵营' },
        { key: 'goblin', label: '🌲 哥布林阵营' }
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
            card.className = 'template-card';
            const canAfford = cost + tpl.cost <= state.settings.maxCost;
            if (!canAfford) card.style.opacity = '0.48';

            card.innerHTML = `
              <div class="template-top">
                <div class="template-name">
                  <span>${tpl.avatar} ${tpl.name}</span>
                  <span class="template-tag ${tpl.factionKey === 'goblin' ? 'goblin' : ''}">${tpl.factionTag}</span>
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
            card.addEventListener('click', () => {
              if (calcSideCost(side) + tpl.cost > state.settings.maxCost) {
                $('draftTip').textContent = `${side === 'blue' ? '蓝方' : '红方'}费用已达上限 (${state.settings.maxCost} 费)，请先移除已有角色或在「规则参数」提高费用上限。`;
                return;
              }
              state.draft[side].push(tpl.key);
              renderDraft();
            });
            poolEl.appendChild(card);
          });
      });

      const selEl = $(`${side}Selected`);
      selEl.innerHTML = '';
      if (state.draft[side].length === 0) {
        selEl.innerHTML = '<span style="font-size:12px;color:#64748b;">尚未选择角色，点击上方角色卡添加</span>';
      } else {
        state.draft[side].forEach((key, idx) => {
          const tpl = UNIT_TEMPLATES[key];
          const chip = document.createElement('button');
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
    $('btnStartBattle').disabled = !ready;
    $('draftTip').textContent = ready
      ? `蓝方 ${state.draft.blue.length} 人 (${calcSideCost('blue')}费) vs 红方 ${state.draft.red.length} 人 (${calcSideCost('red')}费) · 模式：${state.mode === 'pve' ? '人机 PvE' : '双人暗牌热座 PvP'}`
      : '请确保蓝方与红方各自至少选择 1 名出战角色。';
  }

  // =========================================================
  // 6. 战斗初始化、第一回合骑乘与轮次控制
  // =========================================================
  function createUnitInstance(templateKey, side, indexInSide, sameTypeCount) {
    const tpl = UNIT_TEMPLATES[templateKey];
    const sideLabel = side === 'blue' ? '蓝' : '红';
    const suffix = sameTypeCount > 1 ? ` ${indexInSide}` : '';
    return {
      id: `${side}_${templateKey}_${Math.random().toString(36).slice(2, 7)}`,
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
      trainingStacks: 0,
      devourStacks: 0,
      aggressionStacks: 0,
      riderId: null, // 座狼身上的哥布林 ID
      mountedOnId: null, // 哥布林骑乘的座狼 ID
      usedSkillsThisRound: {},
      alive: true,
      devoured: false,
      stats: { dmgDealt: 0, dmgBlocked: 0, kills: 0 }
    };
  }

  async function startBattle() {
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
      units,
      round: 1,
      phase: 1,
      tieFirstSide: 'blue',
      stage: 'setup_mount',
      actingUnitId: null,
      selectedCardId: null, // 当前选中的场上卡片 ID
      selectedActorId: null, // 当前正在编排指令的单位 ID（骑乘时可为座狼或哥布林）
      pendingSkillId: null,
      pendingTargets: [],
      plans: { blue: {}, red: {} },
      pendingLightnings: [], // { id, casterId, casterSide, targetId, snapshotAtk, triggerRound }
      aggressionRecords: [], // { goblinId, targetId }
      fallenThisRound: [], // unitId[]
      totalActionsResolved: 0,
      winner: null
    };

    $('draftPanel').classList.add('hidden');
    $('battleStage').classList.remove('hidden');
    $('timelineBar').classList.remove('hidden');
    $('victoryModal').classList.add('hidden');
    $('redFactionTitle').textContent = state.mode === 'pve' ? '红方阵营 (AI)' : '红方阵营 (玩家二)';
    $('logList').innerHTML = '';

    addLog(
      `⚔ 战斗开始！模式：${state.mode === 'pve' ? '人机 PvE' : '双人暗牌 PvP'}（取整：${roundingLabel()}）`,
      'system'
    );

    renderBattle();
    await handleFirstRoundMounts();
    beginPhase();
  }

  function applyMount(wolf, goblin) {
    wolf.riderId = goblin.id;
    goblin.mountedOnId = wolf.id;
    goblin.maxAp = 2;
    goblin.ap = Math.min(goblin.ap, 2);
    addLog(
      `🐺 ${wolf.name} 触发被动「骑乘」，与 ${goblin.name} 合体为狼骑兵！`,
      wolf.side,
      `移速取座狼(${wolf.spd})｜哥布林攻速降为 2 且禁「躲闪」｜座狼承担所有伤害与负面效果`
    );
  }

  function dismountGoblin(wolf) {
    if (!wolf.riderId) return;
    const rider = getUnitById(wolf.riderId);
    wolf.riderId = null;
    if (rider && rider.alive) {
      rider.mountedOnId = null;
      rider.maxAp = rider.baseMaxAp; // 恢复为 4 攻速上限
      addLog(
        `👺 ${wolf.name} 倒下，骑手 ${rider.name} 翻身下马作为独立单位继续参战！（攻速上限恢复至 ${rider.maxAp}，可用「躲闪」）`,
        rider.side
      );
    }
  }

  async function handleFirstRoundMounts() {
    for (const side of ['blue', 'red']) {
      const wolves = getAliveFieldUnits(side).filter((u) => u.templateKey === 'wolf' && !u.riderId);
      if (wolves.length === 0) continue;

      const isAiSide = state.mode === 'pve' && side === 'red';
      for (const wolf of wolves) {
        const freeGoblins = getAliveFieldUnits(side).filter(
          (u) => u.templateKey === 'goblin' && !u.mountedOnId
        );
        if (freeGoblins.length === 0) break;

        if (isAiSide) {
          applyMount(wolf, freeGoblins[0]);
        } else {
          const picked = await promptMountChoice(wolf, freeGoblins);
          if (picked) {
            applyMount(wolf, picked);
          } else {
            addLog(`🐺 ${wolf.name} 选择本局独立作战（不骑乘）。`, side);
          }
        }
        renderBattle();
      }
    }
  }

  function promptMountChoice(wolf, goblins) {
    return new Promise((resolve) => {
      $('mountModalTitle').textContent = `🐺 ${wolf.name} · 第一回合「骑乘」合体选择`;
      const list = $('mountChoiceList');
      list.innerHTML = '';

      const cleanup = (res) => {
        $('mountModal').classList.add('hidden');
        $('btnSkipMount').onclick = null;
        resolve(res);
      };

      goblins.forEach((g) => {
        const btn = document.createElement('button');
        btn.className = 'choice-btn';
        btn.innerHTML = `
          <div>
            <strong>👺 骑乘 ${g.name}</strong>
            <div style="font-size:11.5px;color:#94a3b8;">合体后每轮协同出手：座狼(攻${wolf.atk}) + 哥布林(攻${g.atk}/暗杀/侵略)</div>
          </div>
          <span>选择合体 →</span>
        `;
        btn.addEventListener('click', () => cleanup(g));
        list.appendChild(btn);
      });

      $('btnSkipMount').onclick = () => cleanup(null);
      $('mountModal').classList.remove('hidden');
    });
  }

  function promptDevourChoice(ogre, corpses) {
    return new Promise((resolve) => {
      const maxCap = Math.floor(ogre.initialMaxHp * 0.2);
      $('devourModalTitle').textContent = `🍖 ${ogre.name} 触发被动「吞食」`;
      $('devourModalDesc').textContent =
        `选择 1 名本回合阵亡的角色吞食，获得其 50% 生命上限（单次上限为初始生命上限 20% = +${maxCap}），并同步提升当前生命。`;
      const list = $('devourChoiceList');
      list.innerHTML = '';

      const cleanup = (res) => {
        $('devourModal').classList.add('hidden');
        $('btnSkipDevour').onclick = null;
        resolve(res);
      };

      corpses.forEach((c) => {
        const rawHalf = calcScaledDamage(c.maxHp > 0 ? c.maxHp : c.initialMaxHp, 0.5);
        const gain = Math.min(rawHalf, maxCap);
        const btn = document.createElement('button');
        btn.className = 'choice-btn';
        btn.innerHTML = `
          <div>
            <strong>${c.avatar} 吞食 ${c.name}</strong>
            <div style="font-size:11.5px;color:#94a3b8;">目标生命上限 ${fmtNum(c.maxHp || c.initialMaxHp)} × 50% = ${fmtNum(rawHalf)}（上限 ${maxCap}）</div>
          </div>
          <span>+ ${fmtNum(gain)} 生命上限</span>
        `;
        btn.addEventListener('click', () => cleanup({ corpse: c, gain }));
        list.appendChild(btn);
      });

      $('btnSkipDevour').onclick = () => cleanup(null);
      $('devourModal').classList.remove('hidden');
    });
  }

  function roundingLabel() {
    if (state.settings.rounding === 'ceil') return '向上取整';
    if (state.settings.rounding === 'floor') return '向下取整';
    return '保留小数';
  }

  function computeTieBreakerSide(round, phase) {
    if (state.settings.tieBreaker === 'blue') return 'blue';
    if (state.settings.tieBreaker === 'random') return Math.random() < 0.5 ? 'blue' : 'red';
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

  function selectFirstUnplannedForSide(side) {
    const b = state.battle;
    const actors = getRequiredPlanActors(side);
    const next = actors.find((a) => !b.plans[side][a.id]) || actors[0] || null;
    if (!next) {
      b.selectedActorId = null;
      b.selectedCardId = null;
      return;
    }
    b.selectedActorId = next.id;
    b.selectedCardId = next.mountedOnId ? next.mountedOnId : next.id;
  }

  function beginPhase() {
    const b = state.battle;
    b.tieFirstSide = computeTieBreakerSide(b.round, b.phase);
    b.plans = { blue: {}, red: {} };
    b.actingUnitId = null;
    b.pendingSkillId = null;
    b.pendingTargets = [];

    const blueActors = getRequiredPlanActors('blue');
    const redActors = getRequiredPlanActors('red');

    // 如果双边都没有剩余攻速（例如被小闪电全部扣光攻速），直接进入回合末结算
    if (blueActors.length === 0 && redActors.length === 0) {
      addLog(`第 ${b.round} 回合所有存活单位已无剩余攻速，直接进入回合末结算。`, 'round');
      finishRoundAndStartNext();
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
        resolvePhase();
        return;
      } else {
        b.stage = 'planning_red';
        selectFirstUnplannedForSide('red');
        renderBattle();
        return;
      }
    }

    b.stage = 'planning_blue';
    selectFirstUnplannedForSide('blue');
    renderBattle();
  }

  // =========================================================
  // 7. 玩家指令编排与嘲讽目标合法性校验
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
    // 骑手哥布林不受嘲讽（伤害与负面只作用于座狼）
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
    if (!actor || actor.side !== side || actor.ap <= 0) return;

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

    // 正在选择技能目标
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

    // 切换己方待编排单位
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
    b.pendingSkillId = null;
    b.pendingTargets = [];

    // 若刚编排完合体座狼，优先自动跳到同卡片的骑手哥布林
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

  function autoFillBasicAttacks() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    getRequiredPlanActors(side).forEach((u) => {
      if (b.plans[side][u.id]) return;
      const basic = getSkillDef(u, 'basic_attack');
      const legal = getLegalTargetsForSkill(u, basic, []);
      if (legal.length > 0) {
        b.plans[side][u.id] = {
          unitId: u.id,
          skillId: 'basic_attack',
          targets: [legal[0]]
        };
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
    b.pendingSkillId = null;
    b.pendingTargets = [];
    selectFirstUnplannedForSide(side);
    renderBattle();
  }

  function handleCommitSide() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    const required = getRequiredPlanActors(side);
    const plannedCount = required.filter((u) => Boolean(b.plans[side][u.id])).length;
    if (plannedCount < required.length) return;

    if (side === 'blue') {
      const redActors = getRequiredPlanActors('red');
      if (redActors.length === 0) {
        resolvePhase();
        return;
      }

      if (state.mode === 'pve') {
        generateAiPlans();
        resolvePhase();
      } else {
        b.stage = 'pvp_handoff';
        b.selectedCardId = null;
        b.selectedActorId = null;
        b.pendingSkillId = null;
        b.pendingTargets = [];
        $('curtainTitle').textContent = `第 ${b.round} 回合 · 第 ${b.phase} 轮：蓝方已暗选完毕`;
        $('curtainDesc').textContent = '蓝方指令现已隐藏。请交由红方玩家进行本轮暗选，双方锁定后将同时揭晓并按移速结算！';
        $('pvpCurtain').classList.remove('hidden');
        renderBattle();
      }
    } else {
      resolvePhase();
    }
  }

  // =========================================================
  // 8. 全 6 角色战术 AI 决策（红方）
  // =========================================================
  function generateAiPlans() {
    const b = state.battle;
    const aiActors = getRequiredPlanActors('red');
    const enemies = getAliveFieldUnits('blue');
    if (enemies.length === 0) return;

    const shieldedThisPhase = new Set();

    aiActors.forEach((u) => {
      const basic = getSkillDef(u, 'basic_attack');
      const legalEnemies = getLegalTargetsForSkill(u, basic, []).map(getUnitById).filter(Boolean);
      if (legalEnemies.length === 0) return;

      // 剑士 AI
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
          (e) => (e.templateKey === 'swordsman' || e.templateKey === 'ogre') && e.ap > 0
        );
        if (canUseSkill(u, block) && !u.blockActive && threat && Math.random() < 0.36) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'block', targets: [u.id] };
          return;
        }
        if (canUseSkill(u, heavy) && Math.random() < 0.72) {
          const t = [...legalEnemies].sort((a, c) => (a.blockActive ? 50 : 0) + a.hp - ((c.blockActive ? 50 : 0) + c.hp))[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [t.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 盾卫 AI
      if (u.templateKey === 'shieldbearer') {
        const guard = getSkillDef(u, 'guard');
        const taunt = getSkillDef(u, 'taunt');
        const allies = getAliveFieldUnits('red');
        if (canUseSkill(u, guard)) {
          const endangered = [...allies]
            .filter((a) => !shieldedThisPhase.has(a.id))
            .sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
          if (endangered && (endangered.hp / endangered.maxHp < 0.75 || Math.random() < 0.48)) {
            shieldedThisPhase.add(endangered.id);
            b.plans.red[u.id] = { unitId: u.id, skillId: 'guard', targets: [endangered.id] };
            return;
          }
        }
        if (canUseSkill(u, taunt) && (enemies.length >= 2 || Math.random() < 0.55)) {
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

      // 魔法学徒 AI
      if (u.templateKey === 'mage_apprentice') {
        const lightning = getSkillDef(u, 'mini_lightning');
        const ball = getSkillDef(u, 'magic_ball');
        // 选择血量相对健康的敌方目标释放小闪电，避免目标提前死亡反噬己方
        if (canUseSkill(u, lightning) && u.hp >= 10) {
          const durable = [...legalEnemies].sort((a, c) => (c.hp + c.shield) - (a.hp + a.shield))[0];
          if (durable && durable.hp + durable.shield >= 12 && Math.random() < 0.65) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'mini_lightning', targets: [durable.id] };
            return;
          }
        }
        if (canUseSkill(u, ball) && Math.random() < 0.72) {
          const fast = [...legalEnemies].sort((a, c) => getEffectiveSpd(c) - getEffectiveSpd(a))[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'magic_ball', targets: [fast.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 哥布林 AI（含骑手状态）
      if (u.templateKey === 'goblin') {
        const evade = getSkillDef(u, 'evade');
        const assassinate = getSkillDef(u, 'assassinate');
        if (canUseSkill(u, evade) && !u.mountedOnId && u.tempDodge < 2 && u.hp <= 11 && Math.random() < 0.45) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'evade', targets: [u.id] };
          return;
        }
        if (canUseSkill(u, assassinate)) {
          // 优先用暗杀点名处于躲闪态或无护盾的敌人触发侵略
          const target = [...legalEnemies].sort((a, c) => {
            const sA = (getEffectiveDodge(a) >= 2 ? -30 : 0) + a.shield * 3 + a.hp;
            const sC = (getEffectiveDodge(c) >= 2 ? -30 : 0) + c.shield * 3 + c.hp;
            return sA - sC;
          })[0];
          b.plans.red[u.id] = { unitId: u.id, skillId: 'assassinate', targets: [target.id] };
          return;
        }
        // 普攻尽量打无护盾且本回合尚未被本哥布林侵略的目标
        const target = [...legalEnemies].sort((a, c) => a.shield * 5 + a.hp - (c.shield * 5 + c.hp))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [target.id] };
        return;
      }

      // 座狼 AI
      if (u.templateKey === 'wolf') {
        const blood = getSkillDef(u, 'bloodthirst');
        const charge = getSkillDef(u, 'charge');
        if (canUseSkill(u, blood)) {
          const injured = legalEnemies.find((e) => e.hp < e.maxHp);
          if (injured || Math.random() < 0.65) {
            const t = injured || legalEnemies[0];
            b.plans.red[u.id] = { unitId: u.id, skillId: 'bloodthirst', targets: [t.id] };
            return;
          }
        }
        if (canUseSkill(u, charge) && !u.chargeNextRound && b.phase === 2 && Math.random() < 0.45) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'charge', targets: [u.id] };
          return;
        }
        const t = [...legalEnemies].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
        return;
      }

      // 食人魔 AI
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
  // 9. 开牌与按移速逐条结算引擎
  // =========================================================
  async function resolvePhase() {
    const b = state.battle;
    b.stage = 'resolving';
    b.selectedCardId = null;
    b.selectedActorId = null;
    b.pendingSkillId = null;
    b.pendingTargets = [];

    // 收集本轮有指令的场上单位（包含骑手有指令的座狼卡片）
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
      return Boolean(plan && plan.skillId === 'taunt');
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
    await sleep(getAnimDelay(520));

    for (let i = 0; i < orderedCards.length; i++) {
      const cardUnit = orderedCards[i];
      const rider = cardUnit.riderId ? getUnitById(cardUnit.riderId) : null;

      // 组合本卡片本轮要执行的行动序列（独立单位 1 条；狼骑兵至多 2 条）
      const subActors = [];
      if (rider && b.plans[cardUnit.side][rider.id]) {
        if (state.settings.mountOrder === 'goblin_first') {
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
        const plan = b.plans[actor.side][actor.id];
        if (!plan) continue;
        const skill = getSkillDef(actor, plan.skillId);

        b.actingUnitId = actor.mountedOnId ? actor.mountedOnId : actor.id;
        renderBattle();

        const isTauntAct = skill.id === 'taunt';
        $('revealStepTag').textContent = isTauntAct
          ? `结算 ${i + 1} / ${orderedCards.length} · ⚡ 嘲讽先制`
          : `结算 ${i + 1} / ${orderedCards.length} · 移速 ${getEffectiveSpd(cardUnit)}`;
        $('revealActor').textContent = `${actor.avatar} ${actor.name}${actor.mountedOnId ? ' (骑乘)' : ''}`;

        if (!actor.alive) {
          $('revealDesc').textContent = `已被先手击杀，原定「${skill.name}」中断作废！`;
          addLog(`☠️ ${actor.name} 已被先手击杀，原定指令「${skill.name}」无法执行！`, 'kill');
          await sleep(getAnimDelay(650));
          continue;
        }

        // 魔法学徒被动「不靠谱的魔法」判定（仅限技能，不含普攻）
        let skipApCost = false;
        let skillFizzled = false;
        if (actor.templateKey === 'mage_apprentice' && skill.isSkill) {
          const roll = Math.floor(Math.random() * 3);
          if (roll === 0) {
            skipApCost = true;
            addLog(`✨ ${actor.name} 触发「不靠谱的魔法」→ 幸运节能！本次「${skill.name}」不消耗攻速！`, 'magic');
            spawnFloatText(b.actingUnitId, '✨ 0攻速施法', 'magic');
          } else if (roll === 2) {
            skillFizzled = true;
            addLog(
              `💨 ${actor.name} 触发「不靠谱的魔法」→ 魔法哑火！消耗 1 攻速与技能次数，「${skill.name}」失效跳过本轮！`,
              'magic'
            );
            $('revealDesc').textContent = `「不靠谱的魔法」抽中哑火，「${skill.name}」失效！`;
            spawnFloatText(b.actingUnitId, '💨 哑火失效', 'miss');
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
          await executeSingleAction(actor, skill, plan.targets);
        }

        renderBattle();
        const winner = checkVictory();
        if (winner) {
          finishBattle(winner);
          return;
        }
        await sleep(getAnimDelay(720));
      }
    }

    b.actingUnitId = null;
    $('revealCallout').classList.add('hidden');

    // 检查本回合是否还有单位有剩余攻速
    if (getRequiredPlanActors().length > 0) {
      b.phase += 1;
      beginPhase();
    } else {
      await finishRoundAndStartNext();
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

  async function executeSingleAction(actor, skill, targetIds) {
    const logSide = actor.side;
    const visualId = actor.mountedOnId ? actor.mountedOnId : actor.id;

    // 1. 剑士「格挡」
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

    // 2. 盾卫「守卫」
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

    // 3. 哥布林「躲闪」
    if (skill.id === 'evade') {
      actor.tempDodge = 2;
      $('revealDesc').textContent = '进入「躲闪」态（下一次受击躲避值 = 2）';
      addLog(
        `${actor.name} 使用「${skill.name}」，下一次受到攻击时躲避值提升为 2！`,
        logSide,
        '攻击躲闪值 < 2 的攻击将被直接闪避（如普攻/重击）；躲闪值 ≥ 2（如暗杀）可击穿'
      );
      spawnFloatText(visualId, '💨 躲闪值 2', 'buff');
      return;
    }

    // 4. 座狼「冲锋」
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

    // 5. 魔法学徒「小闪电」（延迟至下回合第 1 轮开始前移速 +∞ 触发）
    if (skill.id === 'mini_lightning') {
      const target = getUnitById(targetIds[0]);
      if (!target || !target.alive) {
        $('revealDesc').textContent = '目标已阵亡，「小闪电」引导落空。';
        addLog(`${actor.name} 尝试锁定「小闪电」，但目标已阵亡。`, logSide);
        return;
      }
      state.battle.pendingLightnings.push({
        id: `lt_${Math.random().toString(36).slice(2, 7)}`,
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

    // 6. 直接伤害类技能（普攻 / 重击 / 嘲讽 / 魔法球 / 暗杀 / 嗜血 / 食人魔重击）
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
      if (skill.id === 'bloodthirst' && target.hp < target.maxHp) {
        mult = skill.injuredMultiplier;
        extraTag = '残血触发250%';
      }
      applyDamageHit(actor, target, {
        name: skill.name,
        id: skill.id,
        attackDodge: skill.attackDodge ?? 1,
        multiplier: mult,
        overrideAtk: null,
        extraTag
      });
    }
  }

  /**
   * 核心伤害结算管线：
   * 1. 躲闪命中判定：attackDodge >= effectiveDodge（若目标处于躲闪态，本次受击消耗躲闪态）
   * 2. 格挡减伤：目标攻击 × 300%，并消耗格挡
   * 3. 坚韧减伤：盾卫固定 -1（优先级高于护盾与生命）
   * 4. 护盾吸收
   * 5. 生命扣除 + 命中附加状态（嘲讽 / 魔法球减速 / 哥布林侵略标记）+ 阵亡与座狼下马处理
   */
  function applyDamageHit(attacker, target, opts) {
    const attackDodge = opts.attackDodge ?? 1;
    const targetDodge = getEffectiveDodge(target);
    const hadTempDodge = target.tempDodge > 0;
    const steps = [];

    // 消耗哥布林一次性躲闪状态
    if (hadTempDodge) {
      target.tempDodge = 0;
    }

    // Step 1: 命中判定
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

    // Step 2: 剑士「格挡」
    let blockedAmt = 0;
    if (target.blockActive) {
      const maxBlock = target.atk * 3;
      blockedAmt = Math.min(dmg, maxBlock);
      dmg = Math.max(0, Math.round((dmg - maxBlock) * 10) / 10);
      target.blockActive = false;
      target.stats.dmgBlocked += blockedAmt;
      steps.push(`格挡-${fmtNum(maxBlock)}→${fmtNum(dmg)}`);
      spawnFloatText(target.id, `格挡 -${fmtNum(blockedAmt)}`, 'block');
    }

    // Step 3: 盾卫被动「坚韧」（高于护盾和生命）
    if (target.templateKey === 'shieldbearer' && dmg > 0) {
      const before = dmg;
      dmg = Math.max(0, Math.round((dmg - 1) * 10) / 10);
      target.stats.dmgBlocked += Math.round((before - dmg) * 10) / 10;
      steps.push(`坚韧-1→${fmtNum(dmg)}`);
    }

    // Step 4: 护盾优先抵扣
    let shieldLost = 0;
    if (target.shield > 0 && dmg > 0) {
      shieldLost = Math.min(target.shield, dmg);
      target.shield = Math.max(0, Math.round((target.shield - shieldLost) * 10) / 10);
      dmg = Math.max(0, Math.round((dmg - shieldLost) * 10) / 10);
      steps.push(`护盾吸收 ${fmtNum(shieldLost)}`);
    }

    // Step 5: 生命扣除
    let hpLost = 0;
    if (dmg > 0) {
      hpLost = Math.min(target.hp, dmg);
      target.hp = Math.max(0, Math.round((target.hp - hpLost) * 10) / 10);
      steps.push(`生命 -${fmtNum(hpLost)} (剩 ${fmtNum(target.hp)})`);
    } else {
      steps.push('生命 -0');
    }

    const totalEffective = Math.round((shieldLost + hpLost) * 10) / 10;
    if (attacker) {
      attacker.stats.dmgDealt = Math.round((attacker.stats.dmgDealt + totalEffective) * 10) / 10;
    }

    // 命中附加效果
    const notes = [];
    if (opts.id === 'taunt' && target.hp > 0 && attacker) {
      target.tauntedById = attacker.id;
      notes.push('被「嘲讽」锁定');
    }
    if (opts.id === 'magic_ball' && target.hp > 0) {
      target.spdModThisRound -= 2;
      notes.push(`本回合移速-2（当前速 ${getEffectiveSpd(target)}）`);
    }
    // 哥布林被动「侵略」记录：本回合只要让敌方生命减少过
    if (attacker && attacker.templateKey === 'goblin' && hpLost > 0) {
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
      opts.isLightning ? 'magic' : attacker ? attacker.side : 'system',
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

    if (target.hp <= 0) {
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

    if (killer) killer.stats.kills += 1;
    state.battle.fallenThisRound.push(unit.id);

    // 清除其他单位对其的嘲讽锁定
    state.battle.units.forEach((u) => {
      if (u.tauntedById === unit.id) u.tauntedById = null;
    });

    addLog(`💀 ${unit.name} 生命归零，阵亡退场！`, 'kill');

    // 座狼阵亡时，骑手哥布林立即下马独立参战
    if (unit.riderId) {
      dismountGoblin(unit);
    }
  }

  // =========================================================
  // 10. 回合末结算（训练 + 吞食）与新回合初结算（小闪电 + 侵略）
  // =========================================================
  async function finishRoundAndStartNext() {
    const b = state.battle;
    addLog(`🌙 第 ${b.round} 回合所有角色攻速耗尽，进入回合末结算！`, 'round');

    const aliveAll = getAliveUnits();

    // 1) 剑士被动「训练」
    if (state.settings.trainingScope === 'self') {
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

    // 2) 食人魔被动「吞食」（本回合有任意阵营角色阵亡时，每只存活食人魔可选 1 名吞食）
    const aliveOgres = getAliveFieldUnits().filter((u) => u.templateKey === 'ogre');
    for (const ogre of aliveOgres) {
      const availableCorpses = b.fallenThisRound
        .map(getUnitById)
        .filter((c) => c && !c.alive && !c.devoured);
      if (availableCorpses.length === 0) break;

      const maxCap = Math.floor(ogre.initialMaxHp * 0.2);
      const isAiOgre = state.mode === 'pve' && ogre.side === 'red';

      let chosen = null;
      if (isAiOgre) {
        const best = [...availableCorpses].sort((a, c) => (c.maxHp || c.initialMaxHp) - (a.maxHp || a.initialMaxHp))[0];
        const rawHalf = calcScaledDamage(best.maxHp > 0 ? best.maxHp : best.initialMaxHp, 0.5);
        chosen = { corpse: best, gain: Math.min(rawHalf, maxCap) };
      } else {
        renderBattle();
        chosen = await promptDevourChoice(ogre, availableCorpses);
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

    // 清空本回合阵亡尸体列表，重置所有存活单位的攻速/技能次数/嘲讽/移速修正，并结算座狼冲锋
    b.fallenThisRound = [];
    getAliveUnits().forEach((u) => {
      u.ap = u.maxAp;
      u.usedSkillsThisRound = {};
      u.tauntedById = null;
      u.spdModThisRound = 0;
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
    await sleep(getAnimDelay(550));

    // 新回合初触发器（移速 +∞ 小闪电 + 哥布林侵略）
    const ended = await resolveRoundStartTriggers();
    if (ended) return;

    beginPhase();
  }

  async function resolveRoundStartTriggers() {
    const b = state.battle;

    // A. 魔法学徒「小闪电」（移速正无穷，第 N 回合第 1 轮开始时最先触发）
    const dueLightnings = b.pendingLightnings.filter((l) => l.triggerRound === b.round);
    b.pendingLightnings = b.pendingLightnings.filter((l) => l.triggerRound !== b.round);

    if (dueLightnings.length > 0) {
      addLog(`⚡ 第 ${b.round} 回合初触发「小闪电」（移速 = +∞）！`, 'magic');
      $('revealCallout').classList.remove('hidden');

      for (const lt of dueLightnings) {
        const caster = getUnitById(lt.casterId);
        const origTarget = getUnitById(lt.targetId);
        const backlash = !caster || !caster.alive || !origTarget || !origTarget.alive;

        let finalTarget = origTarget;
        if (backlash) {
          const ownPool = getAliveFieldUnits(lt.casterSide);
          if (ownPool.length === 0) continue;
          finalTarget = ownPool[Math.floor(Math.random() * ownPool.length)];
          addLog(
            `⚠️ 「小闪电」反噬触发！因施法者或原目标提前阵亡，雷电失控劈向己方 ${finalTarget.name}！`,
            'kill'
          );
        }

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
        await sleep(getAnimDelay(750));
      }
      $('revealCallout').classList.add('hidden');
    }

    // B. 哥布林被动「侵略」（下回合初直接修改生命上限，不算伤害，多只哥布林无限叠加）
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
        // 只要目标仍存活则目标上限 -2；只要哥布林仍存活则哥布林上限 +2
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

    return false;
  }

  function checkVictory() {
    const blueAlive = getAliveUnits('blue').length;
    const redAlive = getAliveUnits('red').length;
    if (blueAlive === 0 && redAlive === 0) return 'draw';
    if (redAlive === 0) return 'blue';
    if (blueAlive === 0) return 'red';
    return null;
  }

  function finishBattle(winner) {
    const b = state.battle;
    b.stage = 'finished';
    b.winner = winner;
    b.actingUnitId = null;
    $('revealCallout').classList.add('hidden');
    renderBattle();

    const titleMap = {
      blue: '蓝方阵营获胜！',
      red: state.mode === 'pve' ? '红方 AI 获胜！' : '红方阵营获胜！',
      draw: '双方同归于尽，平局！'
    };

    $('victoryIcon').textContent = winner === 'blue' ? '🏆' : winner === 'red' ? '⚔️' : '⚖️';
    $('victoryTitle').textContent = titleMap[winner];
    $('victorySummary').textContent = `历经 ${b.round} 个回合（第 ${b.phase} 轮）· 共结算 ${b.totalActionsResolved} 次行动。`;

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
  // 11. UI 渲染与动效
  // =========================================================
  function spawnFloatText(unitId, text, cls) {
    const el = document.querySelector(`.unit-card[data-unit-id="${unitId}"]`);
    if (!el) return;
    const ft = document.createElement('div');
    ft.className = `float-text ${cls}`;
    ft.textContent = text;
    el.appendChild(ft);
    setTimeout(() => ft.remove(), 1100);
  }

  function triggerHitShake(unitId) {
    const el = document.querySelector(`.unit-card[data-unit-id="${unitId}"]`);
    if (!el) return;
    el.classList.remove('hit-shake');
    void el.offsetWidth;
    el.classList.add('hit-shake');
  }

  function renderDelayedBar() {
    const b = state.battle;
    const bar = $('delayedBar');
    const list = $('delayedList');
    if (!b || b.pendingLightnings.length === 0) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    list.innerHTML = '';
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
    if (!b) return;

    $('roundNum').textContent = b.round;
    $('phaseNum').textContent = b.phase;
    $('tieBreakerBadge').textContent = b.tieFirstSide === 'blue' ? '蓝方优先' : '红方优先';

    const stageLabels = {
      setup_mount: '骑乘编组',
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

    // 当前技能合法目标高亮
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
        $('bannerText').textContent = `${sideText}暗选阶段：请为所有有剩余攻速的角色分配指令（狼骑兵需分别为座狼与骑手选招），确认后同步开牌！`;
      }
    }

    // 渲染双方场上卡片（不含已骑乘在座狼背上的哥布林）
    ['blue', 'red'].forEach((side) => {
      const container = $(`${side}Units`);
      container.innerHTML = '';
      const fieldUnits = getFieldUnits(side);

      fieldUnits.forEach((u) => {
        const rider = u.riderId ? getUnitById(u.riderId) : null;
        const canUnitOrRiderAct = u.ap > 0 || Boolean(rider && rider.alive && rider.ap > 0);
        const card = document.createElement('div');
        const classes = ['unit-card', side];

        if (!u.alive) classes.push('dead');
        else if (!canUnitOrRiderAct) classes.push('exhausted');
        if (b.selectedCardId === u.id) classes.push('selected');
        if (b.actingUnitId === u.id) classes.push('acting-now');

        if (pendingSkill && u.alive) {
          if (b.pendingTargets.includes(u.id)) {
            classes.push('target-picked');
          } else if (legalTargetIds.includes(u.id)) {
            classes.push(pendingSkill.targetType === 'ally_single' ? 'targetable-ally' : 'targetable-enemy');
          } else if (
            (pendingSkill.targetType.startsWith('enemy') && u.side !== planningSide) ||
            (pendingSkill.targetType === 'ally_single' && u.side === planningSide)
          ) {
            classes.push('target-forbidden');
          }
        }
        card.className = classes.join(' ');
        card.dataset.unitId = u.id;

        let pipsHtml = '<span class="ap-label">攻速</span>';
        for (let i = 0; i < u.maxAp; i++) {
          pipsHtml += `<span class="ap-pip ${i < u.ap ? 'filled' : ''}"></span>`;
        }

        const hpPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100)) : 0;
        const shieldPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.shield / u.maxHp) * 100)) : 0;
        const effSpd = getEffectiveSpd(u);
        const effDodge = getEffectiveDodge(u);
        const spdClass = effSpd > u.spd ? 'buffed' : effSpd < u.spd ? 'debuffed' : '';

        // 骑手框
        let riderHtml = '';
        if (rider && rider.alive) {
          riderHtml = `
            <div class="rider-box">
              <div>
                <div class="rider-title">👺 骑手：${rider.shortName}（免伤/免控）</div>
                <div class="rider-meta">❤️ ${fmtNum(rider.hp)}/${fmtNum(rider.maxHp)} · ⚔️ 攻 ${fmtNum(rider.atk)} · ⚡ 攻速 ${rider.ap}/${rider.maxAp} · 禁躲闪</div>
              </div>
              <span class="status-badge passive">🩸 侵略 +${rider.aggressionStacks}</span>
            </div>
          `;
        }

        // 状态标签
        const badges = [];
        if (!u.alive) {
          badges.push(`<span class="status-badge dead-tag">${u.devoured ? '🍖 已被吞食' : '☠️ 已阵亡'}</span>`);
        } else {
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
          } else if (u.templateKey === 'goblin') {
            badges.push(`<span class="status-badge passive">🩸 侵略 +${u.aggressionStacks} 上限</span>`);
          } else if (u.templateKey === 'ogre') {
            badges.push(`<span class="status-badge passive">🍖 吞食 +${u.devourStacks} 上限</span>`);
          } else if (u.templateKey === 'wolf' && !rider) {
            badges.push('<span class="status-badge passive">🐺 独立座狼</span>');
          }
        }

        // 意图标签（同阵营可见，异阵营隐藏，开牌结算全显）
        let intentHtml = '';
        if (u.alive) {
          if (!canUnitOrRiderAct && b.stage !== 'resolving') {
            intentHtml = '<div class="intent-pill"><div class="intent-line"><span>💤 本回合攻速耗尽，待机至下回合</span></div></div>';
          } else if (b.stage === 'resolving' || planningSide === u.side) {
            const lines = [];
            const actorsForCard = rider && rider.alive ? [u, rider] : [u];
            let allPlanned = true;
            actorsForCard.forEach((act) => {
              if (act.ap <= 0 && b.stage !== 'resolving') {
                lines.push(`<div class="intent-line"><span>${act.avatar} ${act.shortName}</span><span>💤 攻速耗尽</span></div>`);
                return;
              }
              const plan = b.plans[act.side][act.id];
              if (plan) {
                const sk = getSkillDef(act, plan.skillId);
                const tNames = plan.targets.map((tid) => getUnitById(tid)?.shortName || '?').join('、');
                const prefix = b.stage === 'resolving' ? '🃏' : '✓';
                lines.push(
                  `<div class="intent-line"><span>${prefix} ${rider ? act.avatar + ' ' : ''}${sk.name}</span><span>→ ${tNames}</span></div>`
                );
              } else {
                allPlanned = false;
                lines.push(`<div class="intent-line"><span>⏳ ${rider ? act.avatar + ' ' + act.shortName + ' ' : ''}待分配指令…</span></div>`);
              }
            });
            intentHtml = `<div class="intent-pill ${allPlanned ? 'planned' : ''}">${lines.join('')}</div>`;
          } else {
            intentHtml = '<div class="intent-pill secret"><div class="intent-line"><span>🔒 敌方意图保密（开牌后揭晓）</span></div></div>';
          }
        }

        card.innerHTML = `
          <div class="unit-top">
            <div class="unit-identity">
              <div class="unit-avatar">${rider && rider.alive ? '🐺' : u.avatar}</div>
              <div>
                <div class="unit-name">${u.name}${rider && rider.alive ? ' · 狼骑' : ''}</div>
                <div class="unit-sub">${u.factionTag} · ${u.cost}费</div>
              </div>
            </div>
            <div class="ap-pips" title="当前剩余攻速 ${u.ap}/${u.maxAp}">${pipsHtml}</div>
          </div>

          <div class="hp-row">
            <span class="hp-text">❤️ ${fmtNum(u.hp)} / ${fmtNum(u.maxHp)}</span>
            <span class="shield-text">${u.shield > 0 ? `🛡️ 护盾 ${fmtNum(u.shield)}` : ''}</span>
          </div>
          <div class="bar-shell">
            <div class="bar-hp" style="width:${hpPct}%"></div>
            ${u.shield > 0 ? `<div class="bar-shield-overlay" style="width:${shieldPct}%"></div>` : ''}
          </div>

          <div class="stats-strip">
            <span class="stat-chip">⚔️ 攻 <strong>${fmtNum(u.atk)}</strong></span>
            <span class="stat-chip ${spdClass}">💨 移速 <strong>${effSpd}</strong></span>
            <span class="stat-chip">⚡ 攻速 <strong>${u.ap}/${u.maxAp}</strong></span>
            <span class="stat-chip ${effDodge > 0 ? 'buffed' : ''}">🪶 闪避 <strong>${effDodge}</strong></span>
          </div>

          ${riderHtml}
          <div class="status-tags">${badges.join('')}</div>
          ${intentHtml}
        `;

        card.addEventListener('click', () => handleUnitCardClick(u.id));
        container.appendChild(card);
      });
    });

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
        <span>${u.avatar}${rider && rider.alive ? '👺' : ''} ${u.name}</span>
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
        '<div class="brief-title">结算演出 / 编组进行中…</div><div class="brief-sub">请稍候或响应当前弹窗。</div>';
      mountTabs.classList.add('hidden');
      deck.innerHTML = '';
      $('readySummary').innerHTML = '状态：<strong>处理中</strong>';
      $('btnCommitPhase').disabled = true;
      $('btnAutoFill').disabled = true;
      $('btnClearPlans').disabled = true;
      return;
    }

    const required = getRequiredPlanActors(side);
    const plannedCount = required.filter((u) => Boolean(b.plans[side][u.id])).length;
    $('readySummary').innerHTML = `${side === 'blue' ? '蓝方' : '红方'}已就绪：<strong>${plannedCount} / ${required.length}</strong>`;

    $('btnAutoFill').disabled = false;
    $('btnClearPlans').disabled = false;
    $('btnCommitPhase').disabled = plannedCount < required.length;
    $('btnCommitPhase').textContent =
      state.mode === 'pvp' && side === 'blue' && getRequiredPlanActors('red').length > 0
        ? '🔒 锁定蓝方暗牌 → 交由红方'
        : '🔒 锁定本轮指令并开牌';

    const cardUnit = getUnitById(b.selectedCardId);
    const actor = getUnitById(b.selectedActorId);
    if (!actor || actor.side !== side || actor.ap <= 0) {
      brief.innerHTML =
        '<div class="brief-title">请选择一名有剩余攻速的己方角色</div><div class="brief-sub">点击上方己方卡片即可切换编排对象。</div>';
      mountTabs.classList.add('hidden');
      deck.innerHTML = '';
      return;
    }

    // 如果是合体狼骑兵，显示座狼/哥布林双切换标签
    if (cardUnit && cardUnit.riderId) {
      const rider = getUnitById(cardUnit.riderId);
      if (rider && rider.alive) {
        mountTabs.classList.remove('hidden');
        mountTabs.innerHTML = '';
        [cardUnit, rider].forEach((sub) => {
          const tBtn = document.createElement('button');
          const hasPlan = Boolean(b.plans[side][sub.id]);
          tBtn.className = `mount-tab-btn ${b.selectedActorId === sub.id ? 'active' : ''} ${hasPlan ? 'done-tab' : ''}`;
          tBtn.disabled = sub.ap <= 0;
          tBtn.textContent = `${sub.avatar} ${sub.shortName} (剩${sub.ap}攻速) ${hasPlan ? '✓' : '⏳'}`;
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
        taunter
          ? `⚠️ 当前被【${taunter.name}】嘲讽：单体攻击必须锁定该盾卫，群体攻击目标必须包含该盾卫！`
          : actor.templateKey === 'mage_apprentice'
            ? '提示：普攻稳定生效；使用魔法球/小闪电将触发「不靠谱的魔法」(1/3省攻速 / 1/3正常 / 1/3哑火)。'
            : '选择下方招式后点击目标单位；无分支目标的招式将直接锁定。'
      }</div>
    `;

    deck.innerHTML = '';
    const tpl = UNIT_TEMPLATES[actor.templateKey];
    tpl.skills.forEach((skill) => {
      const btn = document.createElement('button');
      const used = actor.usedSkillsThisRound[skill.id] || 0;
      const limit = getSkillLimit(skill);
      const usable = canUseSkill(actor, skill);
      const currentPlan = b.plans[side][actor.id];
      const isSelected =
        b.pendingSkillId === skill.id || (!b.pendingSkillId && currentPlan?.skillId === skill.id);

      btn.className = `skill-btn ${isSelected ? 'active' : ''}`;
      btn.disabled = !usable;

      const limitText =
        actor.mountedOnId && skill.id === 'evade'
          ? '骑乘禁用'
          : limit === Infinity
            ? '无上限'
            : `本回合 ${Math.max(0, limit - used)}/${limit}`;

      btn.innerHTML = `
        <div class="skill-head">
          <span>${skill.name}</span>
          <span class="skill-meta">⚡${skill.apCost} · ${limitText}</span>
        </div>
        <div class="skill-desc">${skill.shortDesc(actor)}</div>
      `;
      btn.addEventListener('click', () => selectSkillForActor(skill.id));
      deck.appendChild(btn);
    });
  }

  // =========================================================
  // 12. 事件绑定与初始化
  // =========================================================
  function bindEvents() {
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.mode = btn.dataset.mode;
        renderDraft();
      });
    });

    document.querySelectorAll('.chip-btn[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = PRESETS[btn.dataset.preset];
        if (!p) return;
        const neededCost = Math.max(
          p.blue.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0),
          p.red.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0)
        );
        if (neededCost > state.settings.maxCost) {
          state.settings.maxCost = Math.ceil(neededCost / 3) * 3;
          $('optMaxCost').value = String(state.settings.maxCost);
        }
        state.draft.blue = [...p.blue];
        state.draft.red = [...p.red];
        renderDraft();
      });
    });

    $('btnStartBattle').addEventListener('click', startBattle);
    $('btnAutoFill').addEventListener('click', autoFillBasicAttacks);
    $('btnClearPlans').addEventListener('click', clearCurrentSidePlans);
    $('btnCommitPhase').addEventListener('click', handleCommitSide);

    $('btnCurtainContinue').addEventListener('click', () => {
      $('pvpCurtain').classList.add('hidden');
      const b = state.battle;
      b.stage = 'planning_red';
      selectFirstUnplannedForSide('red');
      renderBattle();
    });

    const backToDraft = () => {
      state.screen = 'draft';
      state.battle = null;
      $('battleStage').classList.add('hidden');
      $('timelineBar').classList.add('hidden');
      $('victoryModal').classList.add('hidden');
      $('pvpCurtain').classList.add('hidden');
      $('mountModal').classList.add('hidden');
      $('devourModal').classList.add('hidden');
      $('draftPanel').classList.remove('hidden');
      $('phaseStage').textContent = '阵容编排';
      renderDraft();
    };

    $('btnRestartDraft').addEventListener('click', backToDraft);
    $('btnBackToDraft').addEventListener('click', backToDraft);
    $('btnRematch').addEventListener('click', startBattle);

    $('btnToggleSettings').addEventListener('click', () => {
      $('optRounding').value = state.settings.rounding;
      $('optTieBreaker').value = state.settings.tieBreaker;
      $('optTauntLimit').value = String(state.settings.tauntLimit);
      $('optTrainingScope').value = state.settings.trainingScope;
      $('optMountOrder').value = state.settings.mountOrder;
      $('optMaxCost').value = String(state.settings.maxCost);
      $('settingsModal').classList.remove('hidden');
    });
    $('btnToggleGuide').addEventListener('click', () => $('guideModal').classList.remove('hidden'));

    $('btnSaveSettings').addEventListener('click', () => {
      state.settings.rounding = $('optRounding').value;
      state.settings.tieBreaker = $('optTieBreaker').value;
      state.settings.tauntLimit = Number($('optTauntLimit').value);
      state.settings.trainingScope = $('optTrainingScope').value;
      state.settings.mountOrder = $('optMountOrder').value;
      state.settings.maxCost = Number($('optMaxCost').value);
      if (state.screen === 'draft') renderDraft();
      else if (state.battle) renderBattle();
      addLog(
        `⚙ 已更新规则参数：取整=${roundingLabel()}，同速=${$('optTieBreaker').selectedOptions[0].text}，骑乘顺序=${$('optMountOrder').selectedOptions[0].text}`,
        'system'
      );
      $('settingsModal').classList.add('hidden');
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $(btn.dataset.close).classList.add('hidden');
      });
    });

    $('btnClearLog').addEventListener('click', () => {
      $('logList').innerHTML = '';
    });
    $('btnCopyLog').addEventListener('click', async () => {
      const lines = Array.from(document.querySelectorAll('#logList .log-item')).map((el) =>
        el.innerText.replace(/\n/g, ' | ')
      );
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
        $('btnCopyLog').textContent = '已复制';
        setTimeout(() => ($('btnCopyLog').textContent = '复制'), 1200);
      } catch {
        $('btnCopyLog').textContent = '复制失败';
        setTimeout(() => ($('btnCopyLog').textContent = '复制'), 1200);
      }
    });
  }

  bindEvents();
  renderDraft();
})();
