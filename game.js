(() => {
  'use strict';

  // =========================================================
  // 1. 角色模板定义（严格基于《基础设定 v0.1》）
  // =========================================================
  const UNIT_TEMPLATES = {
    swordsman: {
      key: 'swordsman',
      name: '剑士',
      factionTag: '人类阵营',
      cost: 3,
      avatar: '⚔️',
      maxHp: 20,
      atk: 3,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '训练',
      passiveDesc: '每战斗一回合，人类士兵的基础攻击 +1',
      skills: [
        {
          id: 'basic_attack',
          name: '普攻',
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `对单体敌方造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'block',
          name: '一技能 · 格挡',
          apCost: 1,
          limitPerRound: 1,
          targetType: 'self',
          shortDesc: (u) => `防御下一次敌方单次攻击，减伤 ${fmtNum(u.atk * 3)} (300% 攻击)`
        },
        {
          id: 'heavy_strike',
          name: '二技能 · 重击',
          apCost: 1,
          limitPerRound: 1,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 3.0,
          shortDesc: (u) => `对单体敌方造成 ${fmtNum(u.atk * 3)} (300% 攻击) 爆发伤害`
        }
      ]
    },
    shieldbearer: {
      key: 'shieldbearer',
      name: '盾卫',
      factionTag: '人类阵营',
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
          apCost: 1,
          limitPerRound: Infinity,
          targetType: 'enemy_single',
          attackDodge: 1,
          multiplier: 1.0,
          shortDesc: (u) => `对单体敌方造成 ${fmtNum(u.atk)} (100% 攻击) 伤害`
        },
        {
          id: 'guard',
          name: '一技能 · 守卫',
          apCost: 1,
          limitPerRound: 1,
          targetType: 'ally_single',
          shortDesc: (u) => `为自身或队友叠加 ${fmtNum(u.atk * 2)} (200% 攻击) 永久护盾`
        },
        {
          id: 'taunt',
          name: '二技能 · 嘲讽',
          apCost: 1,
          limitPerRound: 1, // 受规则参数 optTauntLimit 控制
          targetType: 'enemy_multi_2',
          attackDodge: 1,
          multiplier: 0.5,
          shortDesc: (u) =>
            `对至多 2 名敌方造成 ${fmtNum(calcScaledDamage(u.atk, 0.5))} (50% 攻击) 伤害，命中后本回合剩余轮次强制锁定自己`
        }
      ]
    }
  };

  const PRESETS = {
    classic: { blue: ['swordsman', 'shieldbearer'], red: ['swordsman', 'shieldbearer'] },
    duel: { blue: ['swordsman'], red: ['swordsman'] },
    spear_shield: { blue: ['swordsman', 'swordsman'], red: ['shieldbearer', 'shieldbearer'] },
    squad3: {
      blue: ['swordsman', 'swordsman', 'shieldbearer'],
      red: ['swordsman', 'shieldbearer', 'shieldbearer']
    }
  };

  // =========================================================
  // 2. 全局状态
  // =========================================================
  const state = {
    screen: 'draft', // 'draft' | 'battle'
    mode: 'pve', // 'pve' | 'pvp'
    settings: {
      rounding: 'ceil', // 'ceil' | 'floor' | 'exact'
      tieBreaker: 'alternate', // 'alternate' | 'blue' | 'random'
      tauntLimit: 1, // 1 | 99
      trainingScope: 'self', // 'self' | 'human_all'
      maxCost: 9
    },
    draft: {
      blue: ['swordsman', 'shieldbearer'],
      red: ['swordsman', 'shieldbearer']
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
    return $('chkFastAnim').checked ? Math.round(baseMs * 0.38) : baseMs;
  }

  function getSkillLimit(skill) {
    if (skill.id === 'taunt') return state.settings.tauntLimit;
    return skill.limitPerRound;
  }

  function getUnitById(id) {
    if (!state.battle) return null;
    return state.battle.units.find((u) => u.id === id) || null;
  }

  function getAliveUnits(side = null) {
    if (!state.battle) return [];
    return state.battle.units.filter((u) => u.alive && (!side || u.side === side));
  }

  function getActiveUnits(side = null) {
    return getAliveUnits(side).filter((u) => u.ap > 0);
  }

  function getActiveTaunter(unit) {
    if (!unit.tauntedById) return null;
    const taunter = getUnitById(unit.tauntedById);
    if (!taunter || !taunter.alive) {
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
    const used = unit.usedSkillsThisRound[skill.id] || 0;
    const limit = getSkillLimit(skill);
    if (used >= limit) return false;
    return true;
  }

  /**
   * 生命上限变更规则（严格实现 v0.1 规则 9-10）
   * 提升时当前生命同量增加；下降时超过新上限则截断，否则不变。
   */
  function modifyMaxHp(unit, delta) {
    if (!unit.alive || delta === 0) return;
    if (delta > 0) {
      unit.maxHp += delta;
      unit.hp += delta;
    } else {
      unit.maxHp = Math.max(1, unit.maxHp + delta);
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
      Object.values(UNIT_TEMPLATES).forEach((tpl) => {
        const card = document.createElement('div');
        card.className = 'template-card';
        const canAfford = cost + tpl.cost <= state.settings.maxCost;
        if (!canAfford) card.style.opacity = '0.5';

        card.innerHTML = `
          <div class="template-top">
            <div class="template-name">
              <span>${tpl.avatar} ${tpl.name}</span>
              <span class="template-tag">${tpl.factionTag}</span>
            </div>
            <span class="template-cost">${tpl.cost} 费</span>
          </div>
          <div class="template-stats">
            <span>❤️ 生命 ${tpl.maxHp}</span>
            <span>⚔️ 攻击 ${tpl.atk}</span>
            <span>⚡ 攻速 ${tpl.maxAp}</span>
            <span>💨 移速 ${tpl.spd}</span>
            <span>🪶 闪避 ${tpl.dodge}</span>
          </div>
          <div class="template-skills">
            <div><strong>被动「${tpl.passiveName}」</strong>：${tpl.passiveDesc}</div>
            <div><strong>技能</strong>：${tpl.skills.filter(s => s.id !== 'basic_attack').map(s => s.name).join(' / ')}</div>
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
      ? `蓝方 ${state.draft.blue.length} 人 vs 红方 ${state.draft.red.length} 人 · 模式：${state.mode === 'pve' ? '人机 PvE' : '双人暗牌热座 PvP'}`
      : '请确保蓝方与红方各自至少选择 1 名出战角色。';
  }

  // =========================================================
  // 6. 战斗初始化与轮次控制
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
      avatar: tpl.avatar,
      cost: tpl.cost,
      maxHp: tpl.maxHp,
      hp: tpl.maxHp,
      atk: tpl.atk,
      baseAtk: tpl.atk,
      maxAp: tpl.maxAp,
      ap: tpl.maxAp,
      spd: tpl.spd,
      dodge: tpl.dodge,
      shield: 0,
      blockActive: false,
      tauntedById: null,
      trainingStacks: 0,
      usedSkillsThisRound: {},
      alive: true,
      stats: { dmgDealt: 0, dmgBlocked: 0, kills: 0 }
    };
  }

  function startBattle() {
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
      stage: 'planning_blue', // 'planning_blue' | 'planning_red' | 'resolving' | 'finished'
      actingUnitId: null,
      selectedUnitId: null,
      pendingSkillId: null,
      pendingTargets: [],
      plans: {
        blue: {}, // unitId -> { unitId, skillId, targets: [id...] }
        red: {}
      },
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
    beginPhase();
  }

  function roundingLabel() {
    if (state.settings.rounding === 'ceil') return '向上取整';
    if (state.settings.rounding === 'floor') return '向下取整';
    return '保留小数';
  }

  function computeTieBreakerSide(round, phase) {
    if (state.settings.tieBreaker === 'blue') return 'blue';
    if (state.settings.tieBreaker === 'random') return Math.random() < 0.5 ? 'blue' : 'red';
    // alternate: 根据总轮次交替
    return (round + phase) % 2 === 0 ? 'blue' : 'red';
  }

  function getSortedTurnOrder(unitsList) {
    const firstSide = state.battle.tieFirstSide;
    return [...unitsList].sort((a, b) => {
      if (b.spd !== a.spd) return b.spd - a.spd;
      if (a.side !== b.side) return a.side === firstSide ? -1 : 1;
      return state.battle.units.indexOf(a) - state.battle.units.indexOf(b);
    });
  }

  function beginPhase() {
    const b = state.battle;
    b.tieFirstSide = computeTieBreakerSide(b.round, b.phase);
    b.plans = { blue: {}, red: {} };
    b.actingUnitId = null;
    b.pendingSkillId = null;
    b.pendingTargets = [];

    const blueActive = getActiveUnits('blue');
    const redActive = getActiveUnits('red');

    addLog(
      `━━ 第 ${b.round} 回合 · 第 ${b.phase} 轮开始（同移速先手：${b.tieFirstSide === 'blue' ? '蓝方' : '红方'}）━━`,
      'round'
    );

    // 如果蓝方本轮无剩余攻速，直接处理红方
    if (blueActive.length === 0) {
      if (state.mode === 'pve') {
        generateAiPlans();
        addLog('蓝方本轮攻速耗尽，红方独立执行剩余攻速轮次。', 'system');
        resolvePhase();
        return;
      } else {
        b.stage = 'planning_red';
        b.selectedUnitId = redActive[0]?.id || null;
        renderBattle();
        return;
      }
    }

    b.stage = 'planning_blue';
    b.selectedUnitId = blueActive[0].id;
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
    const enemies = getAliveUnits(enemySide);
    const allies = getAliveUnits(unit.side);
    const taunter = getActiveTaunter(unit);

    if (skill.targetType === 'self') {
      return [unit.id];
    }

    if (skill.targetType === 'ally_single') {
      return allies.map((a) => a.id);
    }

    if (skill.targetType === 'enemy_single') {
      if (taunter) {
        return [taunter.id];
      }
      return enemies.map((e) => e.id);
    }

    if (skill.targetType === 'enemy_multi_2') {
      const remaining = enemies.filter((e) => !alreadyPickedIds.includes(e.id));
      if (!taunter) {
        return remaining.map((e) => e.id);
      }
      // 群体攻击目标必须包含嘲讽者
      const maxNeed = Math.min(2, enemies.length);
      const hasTaunter = alreadyPickedIds.includes(taunter.id);
      if (!hasTaunter && alreadyPickedIds.length === maxNeed - 1) {
        // 最后一个名额必须选嘲讽者
        return [taunter.id];
      }
      return remaining.map((e) => e.id);
    }

    return [];
  }

  function selectSkillForUnit(skillId) {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side || !b.selectedUnitId) return;

    const unit = getUnitById(b.selectedUnitId);
    if (!unit || unit.side !== side || unit.ap <= 0) return;

    const skill = getSkillDef(unit, skillId);
    if (!skill || !canUseSkill(unit, skill)) return;

    // 自身释放技能（如格挡）：直接锁定计划
    if (skill.targetType === 'self') {
      commitUnitPlan(unit, skill.id, [unit.id]);
      return;
    }

    const legal = getLegalTargetsForSkill(unit, skill, []);
    // 如果单体技能仅有一个合法目标（比如敌方只剩 1 人或被嘲讽强制锁定），直接快速选择但允许用户看到
    if (skill.targetType === 'enemy_single' && legal.length === 1) {
      commitUnitPlan(unit, skill.id, [legal[0]]);
      return;
    }

    if (skill.targetType === 'enemy_multi_2' && legal.length <= 1) {
      commitUnitPlan(unit, skill.id, legal);
      return;
    }

    b.pendingSkillId = skill.id;
    b.pendingTargets = [];
    renderBattle();
  }

  function handleUnitCardClick(clickedUnitId) {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    const clicked = getUnitById(clickedUnitId);
    if (!clicked || !clicked.alive) return;

    // 如果正在为当前选中的角色挑选目标
    if (b.pendingSkillId && b.selectedUnitId) {
      const actor = getUnitById(b.selectedUnitId);
      const skill = getSkillDef(actor, b.pendingSkillId);
      const legalIds = getLegalTargetsForSkill(actor, skill, b.pendingTargets);

      if (legalIds.includes(clickedUnitId)) {
        b.pendingTargets.push(clickedUnitId);
        const enemySide = actor.side === 'blue' ? 'red' : 'blue';
        const needCount =
          skill.targetType === 'enemy_multi_2'
            ? Math.min(2, getAliveUnits(enemySide).length)
            : 1;

        if (b.pendingTargets.length >= needCount) {
          commitUnitPlan(actor, skill.id, [...b.pendingTargets]);
        } else {
          renderBattle();
        }
        return;
      }

      // 若点击了己方其他可行动角色且不是友军技能的合法目标，切换当前选中角色
      if (clicked.side === side && clicked.ap > 0 && skill.targetType !== 'ally_single') {
        b.selectedUnitId = clicked.id;
        b.pendingSkillId = null;
        b.pendingTargets = [];
        renderBattle();
        return;
      }
      return;
    }

    // 普通状态下，点击己方有攻速的存活角色进行切换
    if (clicked.side === side && clicked.ap > 0) {
      b.selectedUnitId = clicked.id;
      b.pendingSkillId = null;
      b.pendingTargets = [];
      renderBattle();
    }
  }

  function commitUnitPlan(unit, skillId, targetIds) {
    const b = state.battle;
    b.plans[unit.side][unit.id] = {
      unitId: unit.id,
      skillId,
      targets: targetIds
    };
    b.pendingSkillId = null;
    b.pendingTargets = [];

    // 自动跳到同阵营下一个尚未编排指令的可行动单位
    const nextUnplanned = getActiveUnits(unit.side).find((u) => !b.plans[unit.side][u.id]);
    if (nextUnplanned) {
      b.selectedUnitId = nextUnplanned.id;
    }
    renderBattle();
  }

  function autoFillBasicAttacks() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    const active = getActiveUnits(side);
    active.forEach((u) => {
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
    const first = getActiveUnits(side)[0];
    b.selectedUnitId = first ? first.id : null;
    renderBattle();
  }

  function handleCommitSide() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    if (!side) return;

    const active = getActiveUnits(side);
    const plannedCount = active.filter((u) => Boolean(b.plans[side][u.id])).length;
    if (plannedCount < active.length) return;

    if (side === 'blue') {
      const redActive = getActiveUnits('red');
      if (redActive.length === 0) {
        resolvePhase();
        return;
      }

      if (state.mode === 'pve') {
        generateAiPlans();
        resolvePhase();
      } else {
        // 双人热座：弹出隐私遮罩
        b.stage = 'pvp_handoff';
        b.selectedUnitId = null;
        b.pendingSkillId = null;
        b.pendingTargets = [];
        $('curtainTitle').textContent = `第 ${b.round} 回合 · 第 ${b.phase} 轮：蓝方已暗选完毕`;
        $('curtainDesc').textContent = '蓝方指令现已隐藏。请交由红方玩家进行本轮暗选，双方锁定后将同时揭晓并按移速结算！';
        $('pvpCurtain').classList.remove('hidden');
        renderBattle();
      }
    } else {
      // PvP 红方锁定后直接开牌结算
      resolvePhase();
    }
  }

  // =========================================================
  // 8. 战术 AI 决策（红方）
  // =========================================================
  function generateAiPlans() {
    const b = state.battle;
    const aiUnits = getActiveUnits('red');
    const enemies = getAliveUnits('blue');
    if (enemies.length === 0) return;

    // 记录己方同阵营协同意图（规则：同阵营彼此知晓）
    const shieldedThisPhase = new Set();

    aiUnits.forEach((u) => {
      const taunter = getActiveTaunter(u);
      const aliveAllies = getAliveUnits('red');

      if (u.templateKey === 'swordsman') {
        const heavy = getSkillDef(u, 'heavy_strike');
        const block = getSkillDef(u, 'block');
        const basic = getSkillDef(u, 'basic_attack');
        const legalEnemyIds = getLegalTargetsForSkill(u, basic, []);
        const legalEnemies = legalEnemyIds.map(getUnitById).filter(Boolean);

        // 1) 斩杀检测：重击能击杀目标则优先重击
        if (canUseSkill(u, heavy)) {
          const lethalTarget = legalEnemies.find((e) => {
            const raw = calcScaledDamage(u.atk, 3.0);
            const eff = e.templateKey === 'shieldbearer' ? Math.max(0, raw - 1) : raw;
            return !e.blockActive && eff >= e.hp + e.shield;
          });
          if (lethalTarget) {
            b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [lethalTarget.id] };
            return;
          }
        }

        // 2) 读牌博弈：若敌方存在还有重击的剑士，且自己没格挡，有概率预判格挡
        const enemySwordsmanThreat = enemies.some(
          (e) =>
            e.templateKey === 'swordsman' &&
            e.ap > 0 &&
            !(e.usedSkillsThisRound.heavy_strike >= 1)
        );
        if (canUseSkill(u, block) && !u.blockActive && enemySwordsmanThreat && Math.random() < 0.42) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'block', targets: [u.id] };
          return;
        }

        // 3) 若重击可用，倾向打非格挡的脆皮/低血目标
        if (canUseSkill(u, heavy) && Math.random() < 0.72) {
          const sorted = [...legalEnemies].sort((a, c) => {
            const scoreA = (a.blockActive ? 50 : 0) + (a.hp + a.shield);
            const scoreC = (c.blockActive ? 50 : 0) + (c.hp + c.shield);
            return scoreA - scoreC;
          });
          b.plans.red[u.id] = { unitId: u.id, skillId: 'heavy_strike', targets: [sorted[0].id] };
          return;
        }

        // 4) 普攻收割最低有效血量（或试探破敌方格挡）
        const target = [...legalEnemies].sort((a, c) => (a.hp + a.shield) - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [target.id] };
        return;
      }

      if (u.templateKey === 'shieldbearer') {
        const guard = getSkillDef(u, 'guard');
        const taunt = getSkillDef(u, 'taunt');
        const basic = getSkillDef(u, 'basic_attack');

        // 1) 若队友残血或为剑士且未套盾，优先守卫
        if (canUseSkill(u, guard)) {
          const endangered = [...aliveAllies]
            .filter((a) => !shieldedThisPhase.has(a.id))
            .sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
          const shouldGuard =
            endangered &&
            (endangered.hp / endangered.maxHp < 0.72 ||
              (endangered.templateKey === 'swordsman' && Math.random() < 0.58));
          if (shouldGuard) {
            shieldedThisPhase.add(endangered.id);
            b.plans.red[u.id] = { unitId: u.id, skillId: 'guard', targets: [endangered.id] };
            return;
          }
        }

        // 2) 若嘲讽可用且敌方有高攻/多攻速目标（且本回合仍有后续轮次），优先嘲讽
        const enemiesWithFutureAp = enemies.filter((e) => e.ap >= 2 || e.templateKey === 'swordsman');
        if (canUseSkill(u, taunt) && (enemiesWithFutureAp.length > 0 || Math.random() < 0.5)) {
          const picked = [];
          const sortedEnemies = [...enemies].sort((a, c) => {
            // 优先嘲讽剑士和高剩余攻速单位
            const sA = (a.templateKey === 'swordsman' ? 10 : 0) + a.ap;
            const sC = (c.templateKey === 'swordsman' ? 10 : 0) + c.ap;
            return sC - sA;
          });
          if (taunter) {
            picked.push(taunter.id);
          }
          for (const e of sortedEnemies) {
            if (picked.length >= Math.min(2, enemies.length)) break;
            if (!picked.includes(e.id)) picked.push(e.id);
          }
          b.plans.red[u.id] = { unitId: u.id, skillId: 'taunt', targets: picked };
          return;
        }

        // 3) 其次若守卫还没用且自身没护盾，给自己套盾
        if (canUseSkill(u, guard) && u.shield === 0) {
          b.plans.red[u.id] = { unitId: u.id, skillId: 'guard', targets: [u.id] };
          return;
        }

        // 4) 普攻
        const legal = getLegalTargetsForSkill(u, basic, []);
        const target = legal
          .map(getUnitById)
          .sort((a, c) => (a.hp + a.shield) - (c.hp + c.shield))[0];
        b.plans.red[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [target.id] };
      }
    });
  }

  // =========================================================
  // 9. 开牌与按移速逐条结算引擎
  // =========================================================
  async function resolvePhase() {
    const b = state.battle;
    b.stage = 'resolving';
    b.selectedUnitId = null;
    b.pendingSkillId = null;
    b.pendingTargets = [];

    const allPlans = [...Object.values(b.plans.blue), ...Object.values(b.plans.red)];
    const orderedUnits = getSortedTurnOrder(
      allPlans.map((p) => getUnitById(p.unitId)).filter(Boolean)
    );

    renderBattle();
    $('revealCallout').classList.remove('hidden');
    $('bannerText').textContent = '双方指令已同步揭晓！正在按移速顺序逐条结算……';

    // 开牌总览日志
    const revealSummary = orderedUnits
      .map((u) => {
        const plan = b.plans[u.side][u.id];
        const sk = getSkillDef(u, plan.skillId);
        return `${u.name}(移速${u.spd})→${sk.name}`;
      })
      .join(' ｜ ');
    addLog(`🃏 本轮开牌序：${revealSummary}`, 'system');
    await sleep(getAnimDelay(550));

    for (let i = 0; i < orderedUnits.length; i++) {
      const actor = orderedUnits[i];
      const plan = b.plans[actor.side][actor.id];
      const skill = getSkillDef(actor, plan.skillId);

      b.actingUnitId = actor.id;
      renderBattle();

      $('revealStepTag').textContent = `结算 ${i + 1} / ${orderedUnits.length} · 移速 ${actor.spd}`;
      $('revealActor').textContent = `${actor.avatar} ${actor.name}`;

      // 关键规则：先手击杀后手，后手无法发出行动
      if (!actor.alive) {
        $('revealDesc').textContent = `已被先手击杀，原定「${skill.name}」中断作废！`;
        addLog(`☠️ ${actor.name} 已被先手击杀，原定指令「${skill.name}」无法执行！`, 'kill');
        await sleep(getAnimDelay(750));
        continue;
      }

      // 扣除攻速与记录技能次数
      actor.ap = Math.max(0, actor.ap - skill.apCost);
      actor.usedSkillsThisRound[skill.id] = (actor.usedSkillsThisRound[skill.id] || 0) + 1;
      b.totalActionsResolved += 1;

      await executeSingleAction(actor, skill, plan.targets);
      renderBattle();

      // 每次行动后立刻检查胜负
      const winner = checkVictory();
      if (winner) {
        finishBattle(winner);
        return;
      }

      await sleep(getAnimDelay(780));
    }

    b.actingUnitId = null;
    $('revealCallout').classList.add('hidden');

    // 检查本回合是否还有角色有剩余攻速
    const stillActive = getActiveUnits();
    if (stillActive.length > 0) {
      b.phase += 1;
      beginPhase();
    } else {
      await finishRoundAndStartNext();
    }
  }

  async function executeSingleAction(actor, skill, targetIds) {
    const logSide = actor.side;

    // 1. 剑士「格挡」
    if (skill.id === 'block') {
      actor.blockActive = true;
      const reduction = actor.atk * 3;
      $('revealDesc').textContent = `架起「格挡」（下一次敌方单次攻击减伤 ${fmtNum(reduction)}）`;
      addLog(
        `${actor.name} 使用「${skill.name}」，进入防御姿态！`,
        logSide,
        `消耗 1 攻速｜下一次敌方单次攻击减伤 ${fmtNum(actor.atk)}×300% = ${fmtNum(reduction)}`
      );
      spawnFloatText(actor.id, `格挡 -${fmtNum(reduction)}`, 'block');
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

    // 3. 伤害类技能（普攻 / 重击 / 嘲讽）
    const validTargets = targetIds.map(getUnitById).filter((t) => t && t.alive);
    if (validTargets.length === 0) {
      $('revealDesc').textContent = `目标均已阵亡，「${skill.name}」落空。`;
      addLog(`${actor.name} 使用「${skill.name}」，但目标已阵亡，攻击落空。`, logSide);
      return;
    }

    const targetNames = validTargets.map((t) => t.shortName).join('、');
    $('revealDesc').textContent = `对 ${targetNames} 发动「${skill.name}」`;

    for (const target of validTargets) {
      if (!target.alive) continue;
      applyDamageHit(actor, target, skill);
    }
  }

  /**
   * 核心伤害结算管线（100% 对照 v0.1 规则）：
   * 1. 躲闪命中判定：attackDodge >= target.dodge
   * 2. 格挡减伤：若目标处于格挡态，减少 目标攻击 × 300%，并消耗格挡
   * 3. 坚韧减伤：盾卫受到的所有单次伤害固定 -1，优先级高于护盾与生命
   * 4. 护盾吸收：优先扣护盾
   * 5. 生命扣除与阵亡判定
   */
  function applyDamageHit(attacker, target, skill) {
    const attackDodge = skill.attackDodge ?? 1;
    const steps = [];

    // Step 1: 命中判定
    if (attackDodge < target.dodge) {
      addLog(
        `${attacker.name} 的「${skill.name}」未能击中 ${target.name}（闪避成功）！`,
        attacker.side,
        `命中判定：攻击躲闪值 ${attackDodge} < 目标躲闪值 ${target.dodge}`
      );
      spawnFloatText(target.id, 'MISS 闪避', 'miss');
      return;
    }
    steps.push(`命中(${attackDodge}≥${target.dodge})`);

    // 原始伤害
    let dmg = calcScaledDamage(attacker.atk, skill.multiplier);
    steps.push(`基础 ${fmtNum(attacker.atk)}×${Math.round(skill.multiplier * 100)}%=${fmtNum(dmg)}`);

    // Step 2: 剑士「格挡」判定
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

    // Step 3: 盾卫被动「坚韧」判定（高于护盾与生命）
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
    attacker.stats.dmgDealt = Math.round((attacker.stats.dmgDealt + totalEffective) * 10) / 10;

    // 嘲讽命中施加状态（只要攻击命中即可施加，即使最终伤害被减免为 0）
    let tauntNote = '';
    if (skill.id === 'taunt' && target.hp > 0) {
      target.tauntedById = attacker.id;
      tauntNote = `，并被「嘲讽」锁定！`;
    }

    addLog(
      `${attacker.name}「${skill.name}」命中 ${target.name}，造成 ${fmtNum(hpLost)} 点生命伤害` +
        (shieldLost > 0 ? `（破盾 ${fmtNum(shieldLost)}）` : '') +
        tauntNote,
      attacker.side,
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

    // 阵亡处理
    if (target.hp <= 0) {
      target.alive = false;
      target.ap = 0;
      target.shield = 0;
      target.blockActive = false;
      target.tauntedById = null;
      attacker.stats.kills += 1;

      // 若阵亡的是嘲讽来源，立刻解除敌方被其嘲讽的状态
      state.battle.units.forEach((u) => {
        if (u.tauntedById === target.id) {
          u.tauntedById = null;
        }
      });

      addLog(`💀 ${target.name} 生命归零，阵亡退场！`, 'kill');
    }
  }

  async function finishRoundAndStartNext() {
    const b = state.battle;
    addLog(`🌙 第 ${b.round} 回合所有角色攻速耗尽，进入回合末结算！`, 'round');

    // 触发剑士被动「训练」
    const aliveUnits = getAliveUnits();
    if (state.settings.trainingScope === 'self') {
      aliveUnits.forEach((u) => {
        if (u.templateKey === 'swordsman') {
          u.atk += 1;
          u.trainingStacks += 1;
          addLog(`🔥 ${u.name} 触发被动「训练」，基础攻击 +1（当前攻击 ${fmtNum(u.atk)}）。`, u.side);
          spawnFloatText(u.id, '+1 ATK', 'buff');
        }
      });
    } else {
      // human_all：己方每存活一名剑士，己方全体人类基础攻击 +1（或去重+1，这里按每阵营有剑士则人类+1）
      ['blue', 'red'].forEach((side) => {
        const swordsmenCount = aliveUnits.filter(
          (u) => u.side === side && u.templateKey === 'swordsman'
        ).length;
        if (swordsmenCount > 0) {
          aliveUnits
            .filter((u) => u.side === side && u.factionTag === '人类阵营')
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

    // 重置攻速、回合技能上限、本回合嘲讽
    aliveUnits.forEach((u) => {
      u.ap = u.maxAp;
      u.usedSkillsThisRound = {};
      u.tauntedById = null;
    });

    renderBattle();
    await sleep(getAnimDelay(650));

    b.round += 1;
    b.phase = 1;
    beginPhase();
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
  // 10. UI 渲染与动效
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

  function renderBattle() {
    const b = state.battle;
    if (!b) return;

    // 顶部状态栏
    $('roundNum').textContent = b.round;
    $('phaseNum').textContent = b.phase;
    $('tieBreakerBadge').textContent = b.tieFirstSide === 'blue' ? '蓝方优先' : '红方优先';

    const stageLabels = {
      planning_blue: '蓝方暗选中',
      planning_red: '红方暗选中',
      pvp_handoff: '暗牌视角切换',
      resolving: '开牌结算中',
      finished: '战斗结束'
    };
    $('phaseStage').textContent = stageLabels[b.stage] || '';

    // 移速时间轴
    renderTimeline();

    // 阵营状态标签
    const planningSide = getCurrentPlanningSide();
    $('blueFactionStatus').textContent =
      b.stage === 'planning_blue'
        ? '正在暗选'
        : b.stage === 'planning_red' || b.stage === 'pvp_handoff'
          ? '🔒 已暗选锁定'
          : b.stage === 'resolving'
            ? '结算中'
            : '结束';

    $('redFactionStatus').textContent =
      b.stage === 'planning_red'
        ? '正在暗选'
        : b.stage === 'planning_blue'
          ? state.mode === 'pve'
            ? '🔒 同步暗选中'
            : '等待蓝方'
          : b.stage === 'resolving'
            ? '结算中'
            : '结束';

    // 计算当前高亮目标集合
    let legalTargetIds = [];
    let pendingSkill = null;
    if (planningSide && b.selectedUnitId && b.pendingSkillId) {
      const actor = getUnitById(b.selectedUnitId);
      pendingSkill = getSkillDef(actor, b.pendingSkillId);
      legalTargetIds = getLegalTargetsForSkill(actor, pendingSkill, b.pendingTargets);
    }

    // 横幅提示
    if (b.stage === 'planning_blue' || b.stage === 'planning_red') {
      const sideText = planningSide === 'blue' ? '蓝方' : '红方';
      if (pendingSkill) {
        const actor = getUnitById(b.selectedUnitId);
        const taunter = getActiveTaunter(actor);
        if (pendingSkill.targetType === 'enemy_multi_2') {
          const maxNeed = Math.min(2, getAliveUnits(actor.side === 'blue' ? 'red' : 'blue').length);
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
        $('bannerText').textContent = `${sideText}暗选阶段：请为所有仍有剩余攻速的己方角色分配指令，确认后双方同步开牌！`;
      }
    }

    // 渲染双方单位卡片
    ['blue', 'red'].forEach((side) => {
      const container = $(`${side}Units`);
      container.innerHTML = '';
      const sideUnits = b.units.filter((u) => u.side === side);

      sideUnits.forEach((u) => {
        const card = document.createElement('div');
        const classes = ['unit-card', side];
        if (!u.alive) classes.push('dead');
        else if (u.ap <= 0) classes.push('exhausted');
        if (b.selectedUnitId === u.id) classes.push('selected');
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

        // 攻速晶石 pips
        let pipsHtml = '<span class="ap-label">攻速</span>';
        for (let i = 0; i < u.maxAp; i++) {
          pipsHtml += `<span class="ap-pip ${i < u.ap ? 'filled' : ''}"></span>`;
        }

        const hpPct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
        const shieldPct = Math.max(0, Math.min(100, (u.shield / u.maxHp) * 100));

        // 状态标签
        const badges = [];
        if (!u.alive) {
          badges.push('<span class="status-badge dead-tag">☠️ 已阵亡</span>');
        } else {
          if (u.blockActive) {
            badges.push(`<span class="status-badge block">🛡️ 格挡中 (-${fmtNum(u.atk * 3)})</span>`);
          }
          const taunter = getActiveTaunter(u);
          if (taunter) {
            badges.push(`<span class="status-badge taunt">💢 被嘲讽 → ${taunter.shortName}</span>`);
          }
          if (u.templateKey === 'swordsman') {
            badges.push(`<span class="status-badge passive">🔥 训练 +${u.trainingStacks} ATK</span>`);
          } else {
            badges.push('<span class="status-badge passive">💎 坚韧 伤-1</span>');
          }
        }

        // 意图标签（同阵营可见，异阵营暗牌隐藏，开牌结算时双方全可见）
        let intentHtml = '';
        if (u.alive) {
          if (u.ap <= 0 && b.stage !== 'resolving') {
            intentHtml = '<div class="intent-pill">💤 本回合攻速已耗尽，待机至下回合</div>';
          } else if (b.stage === 'resolving') {
            const plan = b.plans[u.side][u.id];
            if (plan) {
              const sk = getSkillDef(u, plan.skillId);
              const tNames = plan.targets.map((tid) => getUnitById(tid)?.shortName || '?').join('、');
              intentHtml = `<div class="intent-pill planned"><span>🃏 ${sk.name}</span><span>→ ${tNames}</span></div>`;
            } else {
              intentHtml = '<div class="intent-pill">💤 本轮无行动</div>';
            }
          } else if (planningSide === u.side) {
            const plan = b.plans[u.side][u.id];
            if (plan) {
              const sk = getSkillDef(u, plan.skillId);
              const tNames = plan.targets.map((tid) => getUnitById(tid)?.shortName || '?').join('、');
              intentHtml = `<div class="intent-pill planned"><span>✓ ${sk.name}</span><span>→ ${tNames}</span></div>`;
            } else {
              intentHtml = '<div class="intent-pill">⏳ 待分配本轮指令…</div>';
            }
          } else {
            // 敌方暗牌提示
            intentHtml = '<div class="intent-pill secret"><span>🔒 敌方意图保密（开牌后揭晓）</span></div>';
          }
        }

        card.innerHTML = `
          <div class="unit-top">
            <div class="unit-identity">
              <div class="unit-avatar">${u.avatar}</div>
              <div>
                <div class="unit-name">${u.name}</div>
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
            <span class="stat-chip">💨 移速 <strong>${u.spd}</strong></span>
            <span class="stat-chip">⚡ 攻速 <strong>${u.ap}/${u.maxAp}</strong></span>
            <span class="stat-chip">🪶 闪避 <strong>${u.dodge}</strong></span>
          </div>

          <div class="status-tags">${badges.join('')}</div>
          ${intentHtml}
        `;

        card.addEventListener('click', () => handleUnitCardClick(u.id));
        container.appendChild(card);
      });
    });

    // 底部指令操作台
    renderCommandDock();
  }

  function renderTimeline() {
    const b = state.battle;
    const track = $('timelineTrack');
    track.innerHTML = '';

    const alive = getAliveUnits();
    const sorted = getSortedTurnOrder(alive);
    sorted.forEach((u) => {
      const node = document.createElement('div');
      const cls = ['timeline-node', u.side];
      if (u.ap <= 0 && b.stage !== 'resolving') cls.push('exhausted');
      if (b.actingUnitId === u.id) cls.push('acting');
      node.className = cls.join(' ');
      node.innerHTML = `
        <span>${u.avatar} ${u.name}</span>
        <span class="timeline-spd">速${u.spd}</span>
      `;
      track.appendChild(node);
    });
  }

  function renderCommandDock() {
    const b = state.battle;
    const side = getCurrentPlanningSide();
    const deck = $('skillDeck');
    const brief = $('activeUnitBrief');

    if (!side) {
      brief.innerHTML =
        '<div class="brief-title">结算演出进行中…</div><div class="brief-sub">正在按照双方移速先后顺序依次执行指令。</div>';
      deck.innerHTML = '';
      $('readySummary').innerHTML = '状态：<strong>开牌结算</strong>';
      $('btnCommitPhase').disabled = true;
      $('btnAutoFill').disabled = true;
      $('btnClearPlans').disabled = true;
      return;
    }

    const activeUnits = getActiveUnits(side);
    const plannedCount = activeUnits.filter((u) => Boolean(b.plans[side][u.id])).length;
    $('readySummary').innerHTML = `${side === 'blue' ? '蓝方' : '红方'}已就绪：<strong>${plannedCount} / ${activeUnits.length}</strong>`;

    $('btnAutoFill').disabled = false;
    $('btnClearPlans').disabled = false;
    $('btnCommitPhase').disabled = plannedCount < activeUnits.length;
    $('btnCommitPhase').textContent =
      state.mode === 'pvp' && side === 'blue' && getActiveUnits('red').length > 0
        ? '🔒 锁定蓝方暗牌 → 交由红方'
        : '🔒 锁定本轮指令并开牌';

    const unit = getUnitById(b.selectedUnitId);
    if (!unit || unit.side !== side || unit.ap <= 0) {
      brief.innerHTML =
        '<div class="brief-title">请选择一名有剩余攻速的己方角色</div><div class="brief-sub">点击上方己方卡片即可切换编排对象。</div>';
      deck.innerHTML = '';
      return;
    }

    const taunter = getActiveTaunter(unit);
    brief.innerHTML = `
      <div class="brief-title">${unit.avatar} 正在为「${unit.name}」编排指令（剩 ${unit.ap} 攻速 · 移速 ${unit.spd}）</div>
      <div class="brief-sub">${
        taunter
          ? `⚠️ 当前被【${taunter.name}】嘲讽：单体攻击必须锁定该盾卫，群体攻击目标必须包含该盾卫！`
          : '选择下方招式后点击目标单位；若招式无目标可选分支将自动锁定。'
      }</div>
    `;

    deck.innerHTML = '';
    const tpl = UNIT_TEMPLATES[unit.templateKey];
    tpl.skills.forEach((skill) => {
      const btn = document.createElement('button');
      const used = unit.usedSkillsThisRound[skill.id] || 0;
      const limit = getSkillLimit(skill);
      const usable = canUseSkill(unit, skill);
      const currentPlan = b.plans[side][unit.id];
      const isSelected =
        b.pendingSkillId === skill.id || (!b.pendingSkillId && currentPlan?.skillId === skill.id);

      btn.className = `skill-btn ${isSelected ? 'active' : ''}`;
      btn.disabled = !usable;

      const limitText = limit === Infinity ? '无上限' : `本回合 ${Math.max(0, limit - used)}/${limit}`;
      btn.innerHTML = `
        <div class="skill-head">
          <span>${skill.name}</span>
          <span class="skill-meta">⚡${skill.apCost} · ${limitText}</span>
        </div>
        <div class="skill-desc">${skill.shortDesc(unit)}</div>
      `;
      btn.addEventListener('click', () => selectSkillForUnit(skill.id));
      deck.appendChild(btn);
    });
  }

  // =========================================================
  // 11. 事件绑定与初始化
  // =========================================================
  function bindEvents() {
    // 模式切换
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.mode = btn.dataset.mode;
        renderDraft();
      });
    });

    // 预设按钮
    document.querySelectorAll('.chip-btn[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = PRESETS[btn.dataset.preset];
        if (!p) return;
        const neededCost = Math.max(
          p.blue.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0),
          p.red.reduce((s, k) => s + UNIT_TEMPLATES[k].cost, 0)
        );
        if (neededCost > state.settings.maxCost) {
          state.settings.maxCost = neededCost;
          $('optMaxCost').value = String(neededCost);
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

    // PvP 隐私遮罩继续
    $('btnCurtainContinue').addEventListener('click', () => {
      $('pvpCurtain').classList.add('hidden');
      const b = state.battle;
      b.stage = 'planning_red';
      const firstRed = getActiveUnits('red')[0];
      b.selectedUnitId = firstRed ? firstRed.id : null;
      renderBattle();
    });

    // 重选阵容 / 再来一局
    const backToDraft = () => {
      state.screen = 'draft';
      state.battle = null;
      $('battleStage').classList.add('hidden');
      $('timelineBar').classList.add('hidden');
      $('victoryModal').classList.add('hidden');
      $('pvpCurtain').classList.add('hidden');
      $('draftPanel').classList.remove('hidden');
      $('phaseStage').textContent = '阵容编排';
      renderDraft();
    };

    $('btnRestartDraft').addEventListener('click', backToDraft);
    $('btnBackToDraft').addEventListener('click', backToDraft);
    $('btnRematch').addEventListener('click', startBattle);

    // 规则参数 & 速查弹窗
    $('btnToggleSettings').addEventListener('click', () => {
      $('optRounding').value = state.settings.rounding;
      $('optTieBreaker').value = state.settings.tieBreaker;
      $('optTauntLimit').value = String(state.settings.tauntLimit);
      $('optTrainingScope').value = state.settings.trainingScope;
      $('optMaxCost').value = String(state.settings.maxCost);
      $('settingsModal').classList.remove('hidden');
    });
    $('btnToggleGuide').addEventListener('click', () => $('guideModal').classList.remove('hidden'));

    $('btnSaveSettings').addEventListener('click', () => {
      state.settings.rounding = $('optRounding').value;
      state.settings.tieBreaker = $('optTieBreaker').value;
      state.settings.tauntLimit = Number($('optTauntLimit').value);
      state.settings.trainingScope = $('optTrainingScope').value;
      state.settings.maxCost = Number($('optMaxCost').value);
      if (state.screen === 'draft') renderDraft();
      else if (state.battle) renderBattle();
      addLog(
        `⚙ 已更新规则参数：取整=${roundingLabel()}，同速=${$('optTieBreaker').selectedOptions[0].text}，嘲讽上限=${state.settings.tauntLimit === 1 ? '1次/回合' : '无限制'}`,
        'system'
      );
      $('settingsModal').classList.add('hidden');
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.close;
        $(targetId).classList.add('hidden');
      });
    });

    // 日志工具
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

  // 启动
  bindEvents();
  renderDraft();
})();
