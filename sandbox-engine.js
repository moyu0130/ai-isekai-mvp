/**
 * 《AI 异世界》棋盘沙盘模式 V1.0（整合版）核心引擎
 * 兼容浏览器全局变量（window.SandboxEngine）与 Node.js（module.exports）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./sandbox-map'), require('./core/templates'));
  } else {
    root.SandboxEngine = factory(root.SandboxMap, root.GameTemplates);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (MapMod, TplMod) {
  'use strict';

  if (!MapMod) {
    throw new Error('SandboxEngine requires SandboxMap to be loaded first.');
  }
  if (!TplMod) {
    throw new Error('SandboxEngine requires GameTemplates (core/templates.js) to be loaded first.');
  }

  const TOWER_SHIELD_PHASE = 'TOWER_SHIELD_PHASE';

  const DEFAULT_SANDBOX_CONFIG = Object.freeze({
    FIRST_PLAYER: 'blue',
    BASE_HP: 150, // 已确定：双方大本营初始均为 150 生命
    BASE_DEF: 0, // 默认 0：每次攻城普攻固定减伤
    BASE_GARRISON_BONUS: 0, // 默认 0：不额外提高驻军属性
    startingElixir: 40, // 可选 40 或 50
    nodeCapacity: Infinity, // 已确定：全图每格均无数量上限
    hiddenMineCount: 1, // 默认第 1 回合 1 个隐秘废弃矿场
    rounding: 'ceil',
    aiDifficulty: 'normal', // easy | normal | hard | master
    mode: 'pve', // pve | pvp
    seed: null
  });

  const {
    SPELLS,
    UNIT_TEMPLATES,
    isMountTemplate,
    getMountCapacity,
    getSkillUsageKey,
    calcScaledDamage: calcScaled
  } = TplMod;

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

  function createUnitObject(game, templateKey, side, labelSuffix = '') {
    const tpl = UNIT_TEMPLATES[templateKey];
    if (!tpl) throw new Error(`Unknown templateKey: ${templateKey}`);
    game.seq += 1;
    const prefix = side === 'blue' ? '蓝' : side === 'red' ? '红' : '中立';
    const unit = {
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
      loneHeroApGrantedRound: 0,
      curses: [],
      confused: false,
      hasUsedMark: false,
      goblinMarkList: [],
      rallySingleBuffs: [],
      usedSkillsThisRound: {},
      alive: true,
      devoured: false,
      flagId: null,
      isRider: false,
      combatParticipatedThisRound: false,
      trainingStacks: 0,
      stats: { dmgDealt: 0, kills: 0 }
    };
    if (game.unitRegistry && (side === 'blue' || side === 'red')) {
      game.unitRegistry.push(unit);
    }
    return unit;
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
      stalemateHints: [],
      events: [],
      lastRoundEvents: [],
      mineElixirEarned: { blue: 0, red: 0 },
      firstSiegeRound: { blue: null, red: null },
      capturedNodes: { blueMines: 0, redMines: 0, blueTower: false, redTower: false },
      keyMoment: null,
      campaign: null,
      recordedFinish: false,
      unitRegistry: [],
      logs: []
    };
    return game;
  }

  function recordRoundEvent(game, ev = {}) {
    if (!game || !Array.isArray(game.lastRoundEvents)) return;
    let visibility = ev.visibility || 'auto';
    if (visibility === 'auto') {
      const phase = ev.phase || 'combat';
      const seesMove = (side) => {
        if (ev.side === side) return true;
        const v = game.vision && game.vision[side];
        if (!v) return false;
        if (ev.fromNodeId && v.visibleNodes.has(ev.fromNodeId)) return true;
        if (ev.toNodeId && v.visibleNodes.has(ev.toNodeId)) return true;
        if (ev.nodeId && v.visibleNodes.has(ev.nodeId)) return true;
        return false;
      };
      const seesNode = (side) => {
        const nid = ev.nodeId || ev.toNodeId || ev.fromNodeId;
        if (!nid) return false;
        return game.bases[side].nodeId === nid ||
          Boolean(game.vision && game.vision[side] && game.vision[side].combatRevealedNodes.has(nid)) ||
          getFlagsAtNode(game, nid, side).length > 0;
      };
      const blue = (phase === 'move' || phase === 'retreat') ? seesMove('blue') : seesNode('blue');
      const red = (phase === 'move' || phase === 'retreat') ? seesMove('red') : seesNode('red');
      if (!blue && !red) return;
      visibility = blue && red ? 'all' : blue ? 'blue' : 'red';
    }
    game.lastRoundEvents.push({
      id: game.lastRoundEvents.length + 1,
      round: game.round,
      phase: ev.phase || 'combat',
      visibility,
      side: ev.side || null,
      nodeId: ev.nodeId || ev.toNodeId || ev.fromNodeId || null,
      fromNodeId: ev.fromNodeId || null,
      toNodeId: ev.toNodeId || null,
      path: Array.isArray(ev.path) ? [...ev.path] : null,
      icon: ev.icon || '•',
      text: String(ev.text || ''),
      dmg: ev.dmg !== undefined ? ev.dmg : null,
      killed: Boolean(ev.killed)
    });
    if (game.lastRoundEvents.length > 240) {
      game.lastRoundEvents.shift();
    }
  }

  function addSandboxLog(game, text, visibility = 'all', nodeId = null, category = 'system') {
    // 事件发生时确定可见方，后来获得视野不能补看未参战时的角色和技能。
    if (visibility === 'all' && nodeId && ['combat','magic','move','kill'].includes(category)) {
      const sees = side => game.bases[side].nodeId === nodeId ||
        game.vision[side]?.combatRevealedNodes.has(nodeId) || getFlagsAtNode(game,nodeId,side).length > 0;
      const blue = sees('blue');
      const red = sees('red');
      if (!blue && !red) return;
      if (!blue || !red) visibility = blue ? 'blue' : 'red';
    }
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

  function getSideAllAliveUnits(game, side) {
    const out = [];
    getPlayerFlags(game, side).forEach((f) => {
      f.members.forEach((m) => {
        if (m.alive) out.push(m);
      });
    });
    return out;
  }

  function isNodeInCombat(game, nid) {
    const b = getFlagsAtNode(game, nid, 'blue').length > 0;
    const r = getFlagsAtNode(game, nid, 'red').length > 0;
    const n = getFlagsAtNode(game, nid, 'neutral').length > 0;
    const blueOnRedBase = b && nid === game.bases.red.nodeId && game.bases.red.hp !== null && game.bases.red.hp > 0;
    const redOnBlueBase = r && nid === game.bases.blue.nodeId && game.bases.blue.hp !== null && game.bases.blue.hp > 0;
    return ((b ? 1 : 0) + (r ? 1 : 0) + (n ? 1 : 0)) >= 2 || blueOnRedBase || redOnBlueBase;
  }

  // §7.2：孤勇只统计「同格战斗中」己方存活战斗单位（含已移动与选脱战，不含基地与观望守军），同回合不重复加 AP
  function refreshLoneHeroForNode(game, nid) {
    const inCombat = isNodeInCombat(game, nid);
    ['blue', 'red'].forEach((side) => {
      const nodeFlags = getFlagsAtNode(game, nid, side);
      const aliveUnitsHere = [];
      nodeFlags.forEach((f) => {
        f.members.forEach((m) => {
          if (m.alive) aliveUnitsHere.push(m);
        });
      });
      const isSoloCombat = inCombat && aliveUnitsHere.length === 1;
      aliveUnitsHere.forEach((u) => {
        if (u.templateKey !== 'knight') return;
        if (isSoloCombat && !u.loneHeroActive) {
          u.loneHeroActive = true;
          u.atk += 1;
          u.maxAp += 1;
          if (u.loneHeroApGrantedRound !== game.round) {
            u.ap += 1;
            u.loneHeroApGrantedRound = game.round;
          }
          u.spd += 1;
        } else if (!isSoloCombat && u.loneHeroActive) {
          u.loneHeroActive = false;
          u.atk = Math.max(1, u.atk - 1);
          u.maxAp = Math.max(1, u.maxAp - 1);
          u.ap = Math.min(u.ap, u.maxAp);
          u.spd = Math.max(1, u.spd - 1);
        }
      });
    });
  }

  function refreshLoneHeroStates(game) {
    MapMod.NODE_IDS.forEach((nid) => refreshLoneHeroForNode(game, nid));
  }

  // §7.4：「最后一个单位」仅按目标所在战场的己方存活小旗判定（骑乘整旗算1；基地/其他格不计；离开战斗时不主动清除）
  function refreshStealthForNode(game, nid) {
    if (!isNodeInCombat(game, nid)) return;
    ['blue', 'red'].forEach((side) => {
      const flagsHere = getFlagsAtNode(game, nid, side);
      if (flagsHere.length === 1 && flagsHere[0].stealthed) {
        flagsHere[0].stealthed = false;
        addSandboxLog(
          game,
          `👁️ ${getPrimaryUnit(flagsHere[0]).name} 在 ${nid} 战场已成为己方最后一个单位，「隐形」立即解除！`,
          'all',
          nid,
          'magic'
        );
      }
    });
  }

  function refreshStealthStates(game) {
    MapMod.NODE_IDS.forEach((nid) => refreshStealthForNode(game, nid));
  }

  // §7.2：鼓舞仅对同格参战队友生效（旗手阵亡后保留至当前轮结束）
  function refreshFlagbearerInspire(game) {
    const byNode = {};
    MapMod.NODE_IDS.forEach((nid) => {
      byNode[nid] = { blue: [], red: [] };
      ['blue', 'red'].forEach((side) => {
        getFlagsAtNode(game, nid, side).forEach((f) => {
          f.members.forEach((m) => {
            if (m.alive && m.templateKey === 'flagbearer') byNode[nid][side].push(m.id);
          });
        });
      });
    });
    game.phaseAliveFlagbearerIds = byNode;
  }

  function getUnitEffectiveSpd(game, flag, unit, combatNodeId = null) {
    const u = unit || getPrimaryUnit(flag);
    if (!u) return 0;
    const basePart = Math.round(u.spd * u.spdMultThisRound) + u.spdModThisRound;
    let inspire = 0;
    if (combatNodeId && flag.nodeId === combatNodeId && isNodeInCombat(game, combatNodeId) && (flag.side === 'blue' || flag.side === 'red')) {
      const nodeMap = game.phaseAliveFlagbearerIds[combatNodeId];
      const liveIds = (nodeMap && nodeMap[flag.side]) || [];
      inspire = liveIds.filter((fid) => fid !== u.id).length;
    }
    return Math.max(0, basePart + inspire);
  }

  function getFlagEffectiveSpd(game, flag, combatNodeId = null) {
    const host = getPrimaryUnit(flag);
    return getUnitEffectiveSpd(game, flag, host, combatNodeId);
  }

  // §2.2 & §7.1：棋盘行军与脱战步数仅取单位或坐骑的基础移速，不受鼓舞/冲锋/孤勇/魔法球影响
  function getFlagMoveRange(flag) {
    const host = getPrimaryUnit(flag);
    if (!host) return 1;
    return MapMod.getMoveRange(host.baseSpd ?? UNIT_TEMPLATES[host.templateKey].spd);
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

  // §8.3 信息保护：规划移动路径与可达预览仅基于己方当前视野内的已知敌占格，严禁泄露视野外隐藏敌军
  function getKnownBlockingNodesForSide(game, observerSide) {
    const v = game.vision[observerSide] || computeVision(game, observerSide);
    const set = new Set();
    v.visibleNodes.forEach((nid) => {
      if (game.flags.some((f) => f.nodeId === nid && isFlagAlive(f) && f.side !== observerSide)) {
        set.add(nid);
      }
    });
    const enemyBaseNode = observerSide === 'blue' ? game.bases.red.nodeId : game.bases.blue.nodeId;
    const enemyBaseSide = observerSide === 'blue' ? 'red' : 'blue';
    if (game.bases[enemyBaseSide].hp !== null && game.bases[enemyBaseSide].hp > 0) {
      set.add(enemyBaseNode);
    }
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

  function getQuestOccupiedNodes(game) {
    return new Set([
      ...game.ordinaryMines.filter((m) => m.active).map((m) => m.nodeId),
      ...game.hiddenMines.filter((hm) => hm.active).map((hm) => hm.nodeId),
      ...game.watchtowers.filter((t) => t.active).map((t) => t.nodeId),
      ...game.flags.filter((f) => isFlagAlive(f)).map((f) => f.nodeId)
    ]);
  }

  function spawnOrdinaryMine(game, nodeId = null) {
    if (game.ordinaryMines.filter((m) => m.active).length >= 2 && !nodeId) return null;
    const occupied = getQuestOccupiedNodes(game);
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
    const occupied = getQuestOccupiedNodes(game);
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
    const occupied = getQuestOccupiedNodes(game);
    const targetNode = nodeId || spawnMineOnPool(game, MapMod.TOWER_CANDIDATE_NODES, occupied);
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
        u.combatParticipatedThisRound = false;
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
    });

    refreshFlagbearerInspire(game);

    // Stage 2：到期效果（确认召唤 / 单体助阵已于上方处理 / 小闪电 / 侵略）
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
        // §7.5：反噬只从原施法格可见己方存活部队中随机选取，空池则落空
        const pool = getPlayerFlags(game, lt.casterSide).filter(
          (f) => !f.stealthed && (!lt.castNodeId || f.nodeId === lt.castNodeId)
        );
        if (pool.length === 0) return;
        const pickFlag = pool[Math.floor(nextRand(game) * pool.length)];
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

    // Stage 3：任务刷新与产出（先普通矿场，再隐秘矿场，最后哨塔；补刷缺额下回合初重试）
    const dueRespawns = game.mineRespawnQueue.filter((q) => q.respawnAtRound <= game.round);
    const futureRespawns = game.mineRespawnQueue.filter((q) => q.respawnAtRound > game.round);
    const remainingRespawns = [];
    dueRespawns.forEach((q) => {
      const spawned = spawnOrdinaryMine(game);
      if (!spawned && game.ordinaryMines.filter((m) => m.active).length < 2) {
        remainingRespawns.push({ ...q, respawnAtRound: game.round + 1 });
      }
    });
    game.mineRespawnQueue = [...futureRespawns, ...remainingRespawns];

    if (game.round === 1 && !setupOpts.skipAutoSpawn) {
      const needMines = 2 - game.ordinaryMines.filter((m) => m.active).length;
      for (let i = 0; i < needMines; i++) spawnOrdinaryMine(game);
      if (game.hiddenMines.length === 0 && game.config.hiddenMineCount > 0) {
        for (let i = 0; i < game.config.hiddenMineCount; i++) spawnHiddenMine(game);
      }
    }

    if (game.round === 15 && !setupOpts.skipAutoSpawn) {
      const needTowers = 2 - game.watchtowers.filter((t) => t.active).length;
      for (let i = 0; i < needTowers; i++) spawnWatchtower(game);
    }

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
      if (game.mineElixirEarned && (m.owner === 'blue' || m.owner === 'red')) {
        game.mineElixirEarned[m.owner] += 2;
      }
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

  // 全图各格均无小旗数量上限，行军仅取基础移速、且仅依据己方当前可见敌占格
  function getLegalMoveTargets(game, flag) {
    if (!isFlagAlive(flag)) return {};
    const steps = getFlagMoveRange(flag);
    const knownBlocking = getKnownBlockingNodesForSide(game, flag.side);
    return MapMod.getReachablePaths(flag.nodeId, steps, knownBlocking);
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
    if (spellKey === 'invisibility_spell' && isNodeInCombat(game, tf.nodeId)) {
      const alliesHere = getFlagsAtNode(game, tf.nodeId, side);
      if (alliesHere.length <= 1) {
        return { ok: false, reason: '独自参战者不能新施放隐形法术' };
      }
    }
    game.orders[side].spells[spellKey] = { spellKey, side, targetFlagId };
    return { ok: true };
  }

  // §7.3 资源冲突校验：同一角色常规行动与指挥额外行动不得争用同一个每回合限 1 次技能
  function validateCommandResourceConflict(actor, normalPlan, commandPlan) {
    if (!normalPlan || !commandPlan) return { ok: true };
    const skN = getSkillDef(actor, normalPlan.skillId);
    const skC = getSkillDef(actor, commandPlan.skillId);
    if (!skN || !skC) return { ok: true };
    if (skN.isSkill && skN.limitPerRound < Infinity && getSkillUsageKey(skN) === getSkillUsageKey(skC)) {
      return {
        ok: false,
        reason: `${actor.name} 的常规行动与指挥额外行动争用每回合限次技能「${skN.name}」`
      };
    }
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
      const dodgeText = `💨 ${targetUnit.name} 闪避了来自 ${attackerUnit ? attackerUnit.name : '天雷'} 的「${opts.name}」。`;
      addSandboxLog(game, dodgeText, 'all', targetFlag.nodeId, 'combat');
      recordRoundEvent(game, {
        phase: 'combat',
        side: attackerFlag ? attackerFlag.side : null,
        nodeId: targetFlag.nodeId,
        icon: '💨',
        text: dodgeText,
        dmg: 0,
        killed: false
      });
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

    if (attackerUnit && attackerUnit.alive) {
      attackerUnit.combatParticipatedThisRound = true;
    }
    if (targetUnit && targetUnit.alive) {
      targetUnit.combatParticipatedThisRound = true;
    }
    if (hpLost > 0 && game.combats[targetFlag.nodeId]) {
      game.combats[targetFlag.nodeId].hpLostThisRound = true;
    }

    // 孤勇命中回血 + 溢盾（仅限于当前同格战斗中的敌方单位命中）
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

    let killedNow = false;
    if (targetUnit.hp <= 0 || targetUnit.maxHp <= 0) {
      killedNow = true;
      handleUnitDeath(game, targetUnit, targetFlag, attackerUnit);
    }

    const totalDmgShown = Math.round((shieldLost + hpLost) * 10) / 10;
    if (totalDmgShown > 0 || killedNow) {
      const actorName = attackerUnit ? attackerUnit.name : '天雷';
      const hitText = `${actorName}「${opts.name}」命中 ${targetUnit.name}（-${totalDmgShown}${shieldLost > 0 ? `，含护盾${shieldLost}` : ''}）${killedNow ? ' · 击杀' : ''}`;
      recordRoundEvent(game, {
        phase: 'combat',
        side: attackerFlag ? attackerFlag.side : null,
        nodeId: targetFlag.nodeId,
        icon: killedNow ? '💀' : '⚔️',
        text: hitText,
        dmg: totalDmgShown,
        killed: killedNow
      });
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

    const currentCombatId = game.combats[flag.nodeId]?.combatId || null;
    if (killerUnit && killerUnit.side !== unit.side) killerUnit.stats.kills += 1;
    game.fallenThisRound.push({ unitId: unit.id, nodeId: flag.nodeId, combatId: currentCombatId });

    game.flags.forEach((f) => {
      f.members.forEach((m) => {
        if (m.tauntedById === unit.id) m.tauntedById = null;
      });
    });

    // 哥布林萨满首次战斗标记召唤登记：仅当目标在原战斗中阵亡时触发
    if (unit.goblinMarkList && unit.goblinMarkList.length > 0) {
      if (currentCombatId) {
        unit.goblinMarkList
          .filter((mk) => mk.combatId === currentCombatId)
          .forEach((mk) => {
            game.pendingSummons.push({
              side: mk.shamanSide,
              summonRound: game.round + 1
            });
          });
      }
      unit.goblinMarkList = [];
    }

    addSandboxLog(game, `💀 ${unit.name} 于 ${flag.nodeId} 阵亡。`, 'all', flag.nodeId, 'kill');

    // 若阵亡的是坐骑主单位且尚有存活骑手：骑手下马为独立小旗，组合护盾/隐形/护符不复制到骑手
    if (!unit.isRider && flag.members.length > 1 && flag.members[0].id === unit.id) {
      const survivingRiders = flag.members.slice(1).filter((r) => r.alive);
      flag.members = [unit];
      flag.stealthed = false;
      survivingRiders.forEach((r) => {
        r.isRider = false;
        r.maxAp = r.baseMaxAp;
        r.shield = 0;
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
          holyProtectedThisRound: false,
          foughtThisRound: flag.foughtThisRound
        };
        r.flagId = rf.id;
        game.flags.push(rf);
      });
    }

    refreshFlagbearerInspire(game, flag.nodeId);
    refreshStealthForNode(game, flag.nodeId);
    refreshLoneHeroForNode(game, flag.nodeId);
  }

  function getEnemyBaseTargetAtNode(game, nodeId, side) {
    const enemySide = side === 'blue' ? 'red' : side === 'red' ? 'blue' : null;
    if (!enemySide) return null;
    const base = game.bases[enemySide];
    if (!base || base.nodeId !== nodeId || base.hp === null || base.hp <= 0) return null;
    return { targetId: `BASE_${base.nodeId}`, baseSide: enemySide, nodeId: base.nodeId };
  }

  function resolveBaseTargetSide(game, targetId) {
    if (targetId === `BASE_${game.bases.blue.nodeId}` || targetId === 'BASE_H') return 'blue';
    if (targetId === `BASE_${game.bases.red.nodeId}` || targetId === 'BASE_G') return 'red';
    return null;
  }

  function applyBaseAttackHit(game, actor, actorFlag, baseSide, nodeId) {
    const base = game.bases[baseSide];
    if (!base || base.hp === null || base.hp <= 0 || base.nodeId !== nodeId) return false;
    const dmg = Math.max(0, actor.atk - (game.config.BASE_DEF || 0));
    base.hp = Math.max(0, Math.round((base.hp - dmg) * 10) / 10);
    if (dmg > 0 && game.combats[nodeId]) {
      game.combats[nodeId].hpLostThisRound = true;
    }
    if (actor && dmg > 0) {
      actor.stats.dmgDealt += dmg;
      const attackerSide = actorFlag ? actorFlag.side : actor.side;
      if (game.firstSiegeRound && (attackerSide === 'blue' || attackerSide === 'red') && game.firstSiegeRound[attackerSide] === null) {
        game.firstSiegeRound[attackerSide] = game.round;
        if (!game.keyMoment) {
          game.keyMoment = `第 ${game.round} 回合，${actor.name} 率先攻入${baseSide === 'blue' ? '蓝方' : '红方'}大本营（${base.nodeId}）！`;
        }
      }
    }
    const siegeText = `🏰 ${actor.name} 攻击 ${baseSide === 'blue' ? '人类' : '哥布林'}大本营 ${base.nodeId}，造成 ${dmg} 伤害（剩余 ${base.hp}）！`;
    addSandboxLog(game, siegeText, 'all', nodeId, 'combat');
    recordRoundEvent(game, {
      phase: 'combat',
      side: actorFlag ? actorFlag.side : null,
      nodeId,
      icon: '🏰',
      text: siegeText,
      dmg,
      killed: base.hp <= 0
    });
    return true;
  }

  // =========================================================
  // AI 与默认手动同格战斗决策
  // =========================================================
  const AI_LEVEL = Object.freeze({ easy: 0, normal: 1, hard: 2, master: 3 });

  // PvP、玩家托管和中立守军有固定水平。调节 PvE 难度只改变电脑方。
  function combatLevel(game, side) {
    const controlled = game.aiSides?.[side] === game.round || (game.config.mode === 'pve' && side === 'red');
    return controlled ? (AI_LEVEL[game.config.aiDifficulty] ?? 1) : 1;
  }

  function combatThreat(flag) {
    return getAliveMembers(flag).reduce((sum, m) => {
      if (!m.ap || m.confused) return sum;
      const burst = UNIT_TEMPLATES[m.templateKey].skills.some(sk =>
        sk.multiplier >= 2 && !m.usedSkillsThisRound[getSkillUsageKey(sk)] && sk.id !== 'mini_lightning');
      return sum + m.atk * (burst ? 3 : 1) + Math.min(3, m.ap) +
        (m.templateKey === 'goblin_shaman' && !m.usedSkillsThisRound.chaos_magic ? 8 : 0);
    }, 0);
  }

  // 每方、每格、每轮独立建立，仅记录己方已锁定的行动，不读取对方暗选。
  function makeCombatPlan(game, side, nodeId) {
    const friends = getFlagsAtNode(game, nodeId, side);
    const enemies = getNodeHostileFlags(game, nodeId, side);
    const base = getEnemyBaseTargetAtNode(game, nodeId, side);
    const threat = new Map(enemies.map(f => [f, combatThreat(f)]));
    const speed = new Map([...friends, ...enemies].map(f => [f, getFlagEffectiveSpd(game, f, nodeId)]));
    const level = combatLevel(game, side);
    const available = friends.filter(f => !f.movedThisRound && !f.retreatingThisRound);
    const siege = available.reduce((total, f) => total + getAliveMembers(f).reduce((s, m) =>
      s + (!m.confused && !getActiveTaunter(game, m, f) && m.ap ? Math.max(0, m.atk - game.config.BASE_DEF) : 0), 0), 0);
    return {
      friends, enemies, base, threat, speed, level, available,
      baseHp: base ? game.bases[base.baseSide].hp : Infinity, siege,
      damage: new Map(), healing: new Map(), protected: new Set(), controlled: new Set(),
      scheduled: new Set(), targeted: new Set(), uses: new Map(), spent: new Map(), taunted: new Set()
    };
  }

  function expectedHit(game, actor, flag, target, skill, ctx) {
    const victim = getPrimaryUnit(target);
    const fresh = !ctx.targeted.has(victim.id);
    if ((skill.attackDodge || 1) < Math.max(victim.dodge, fresh ? victim.tempDodge || 0 : 0)) return 0;
    const wind = actor.windChaserThisRound && ctx.speed.get(flag) > ctx.speed.get(target);
    const wounded = victim.hp < victim.maxHp || (ctx.damage.get(victim.id) || 0) > victim.shield;
    const mult = skill.id === 'bloodthirst' && wounded ? skill.injuredMultiplier : skill.multiplier;
    let dmg = calcScaled(actor.atk + (wind ? 2 : 0), mult || 1, game.config.rounding);
    if (fresh && victim.blockActive && !target.retreatingThisRound) dmg -= victim.atk * 3;
    return Math.max(0, dmg - (hasTenacity(victim) ? 1 : 0));
  }

  function reserveAction(game, actor, flag, plan, ctx) {
    ctx.spent.set(actor.id, (ctx.spent.get(actor.id) || 0) + 1);
    const sk = getSkillDef(actor, plan.skillId);
    if (!sk) return;
    const key = actor.id + ':' + getSkillUsageKey(sk);
    ctx.uses.set(key, (ctx.uses.get(key) || 0) + 1);
    for (const tid of plan.targets || []) {
      if (tid === ctx.base?.targetId && sk.id === 'basic_attack') {
        ctx.baseHp -= Math.max(0, actor.atk - game.config.BASE_DEF);
      }
      if (sk.healRatio) {
        const heal = calcScaled(actor.maxHp, sk.healRatio, game.config.rounding);
        ctx.healing.set(tid, (ctx.healing.get(tid) || 0) + heal);
      }
      if (sk.id === 'guard') ctx.protected.add(tid);
      if (sk.id === 'chaos_magic') ctx.controlled.add(tid);
      if (sk.id === 'taunt') ctx.taunted.add(tid);
      if (!sk.multiplier || actor.templateKey === 'mage_apprentice' && sk.isSkill) continue;
      const target = ctx.enemies.find(f => getPrimaryUnit(f).id === tid);
      if (!target) continue;
      const value = expectedHit(game, actor, flag, target, sk, ctx);
      ctx.damage.set(tid, (ctx.damage.get(tid) || 0) + value);
      ctx.targeted.add(tid);
    }
  }

  function chooseCombatActionForMember(game, actor, flag, nodeId, ctx, bonus = false) {
    if (actor.confused) return { skillId: 'confused_attack', targets: [] };
    const { level, base, enemies, available, speed, threat } = ctx;
    const left = m => m.ap - (ctx.spent.get(m.id) || 0);
    const can = id => {
      const sk = getSkillDef(actor, id);
      if (!sk || left(actor) < sk.apCost || !canUnitUseSkillInCombat(game, actor, flag, sk, { forbidNestedCommand: bonus })) return false;
      const key = getSkillUsageKey(sk);
      return (actor.usedSkillsThisRound[key] || 0) + (ctx.uses.get(actor.id + ':' + key) || 0) < sk.limitPerRound;
    };
    const doSkill = (skillId, id = actor.id) => ({ skillId, targets: [id] });
    const orders = game.orders[flag.side];
    const override = (bonus ? orders?.commandOverrides : orders?.actionOverrides)?.[actor.id];
    if (override && can(override.skillId)) return override;
    const taunter = getActiveTaunter(game, actor, flag);
    const siegeHit = Math.max(0, actor.atk - game.config.BASE_DEF);
    if (base && !taunter && (!enemies.length || (ctx.baseHp > 0 && siegeHit &&
      (ctx.baseHp <= siegeHit || ctx.baseHp <= ctx.siege ||
        (level >= 2 && ctx.baseHp <= ctx.siege * 2 && ctx.available.length >= enemies.length))))) {
      return doSkill('basic_attack', base.targetId);
    }
    if (!enemies.length) return null;
    if (base && !taunter && ctx.baseHp > 0 && enemies.every(f => (ctx.damage.get(getPrimaryUnit(f).id) || 0) >= getPrimaryUnit(f).hp + getPrimaryUnit(f).shield)) return doSkill('basic_attack', base.targetId);

    const remaining = f => {
      const m = getPrimaryUnit(f);
      // 轻松档不跨单位追踪团队累计伤害，保留自然集火误差与难度分层
      return m.hp + m.shield - (level === 0 ? 0 : (ctx.damage.get(m.id) || 0));
    };
    const pickable = taunter && enemies.includes(taunter.flag) ? [taunter.flag] : enemies;
    const living = pickable.filter(f => remaining(f) > 0);
    const pool = living.length ? living : pickable;
    const dmg = (f, id) => expectedHit(game, actor, flag, f, getSkillDef(actor, id), ctx);
    const burst = { knight:'pursuit', ogre:'ogre_smash', swordsman:'heavy_strike', goblin:'assassinate',
      wolf:'bloodthirst', mage_apprentice:'magic_ball', goblin_shaman:'curse_magic' }[actor.templateKey];
    const attack = burst && can(burst) ? burst : 'basic_attack';
    const score = f => {
      const victim = getPrimaryUnit(f);
      const hp = remaining(f);
      const hit = dmg(f, attack);
      const isKill = hit >= hp && hp > 0;
      let value = -hp + (isKill ? 100 : 0) + (hit ? 0 : -60);
      if (level >= 2) {
        value += threat.get(f) * (level === 3 ? 1.6 : 0.8);
        if (ctx.controlled.has(victim.id)) value -= 10;
        if (victim.curses.length) value += 8;
        if (level === 3) {
          const actsAfterMe = speed.get(f) <= speed.get(flag);
          if (isKill && victim.ap > 0 && actsAfterMe) value += 28;
          if (isKill && attack === 'pursuit' && enemies.length >= 2) value += 24;
          if (victim.templateKey === 'knight' && enemies.length === 2) value += 22;
          if (victim.templateKey === 'goblin_shaman' || victim.templateKey === 'flagbearer') value += 10;
        }
      }
      return value;
    };
    let best = pool[0];
    let top = -Infinity;
    if (level === 0 && enemies.length >= 2) {
      // 轻松档多人混战时按自然顺序选目标，不做精细集火
      best = pool[0];
    } else {
      for (const f of pool) {
        const value = score(f);
        if (value > top) { top = value; best = f; }
      }
    }
    const target = getPrimaryUnit(best);
    const basic = doSkill('basic_attack', target.id);
    const hp = remaining(best);
    const canKill = hp > 0 && dmg(best, attack) >= hp;
    const allies = ctx.friends;
    const danger = enemies.some(f => threat.get(f) && getAliveMembers(f).some(m =>
      m.ap && !m.confused && m.atk * 3 >= actor.hp + actor.shield));
    if (canKill && (enemies.length === 1 || actor.templateKey !== 'shieldbearer')) {
      return dmg(best, 'basic_attack') >= hp && attack !== 'pursuit' ? basic : doSkill(attack, target.id);
    }
    // 轻松档下调为新手友好：未触发斩杀时优先普攻，不刻意施放嘲讽/格挡/混乱/治疗连招
    if (level === 0) return basic;

    switch (actor.templateKey) {
      case 'knight': {
        const pursuitAlreadyKills = can('pursuit') && dmg(best, 'pursuit') >= hp;
        const shouldWindChaser = can('wind_chaser') && left(actor) >= 2 && speed.get(best) < speed.get(flag) &&
          !actor.windChaserThisRound && (!danger || level === 0) &&
          !(level === 3 && enemies.length >= 2 && pursuitAlreadyKills);
        if (shouldWindChaser) return doSkill('wind_chaser');
        break;
      }
      case 'shieldbearer': {
        const threats = enemies.filter(f => !f.holyProtectedThisRound && !ctx.taunted.has(getPrimaryUnit(f).id))
          .sort((a,b) => threat.get(b) - threat.get(a));
        if (taunter) threats.unshift(taunter.flag);
        if (can('taunt') && !flag.stealthed && threats.length && (allies.length > 1 || flag.nodeId === game.bases[flag.side]?.nodeId)) {
          return { skillId: 'taunt', targets: [...new Set(threats.map(f => getPrimaryUnit(f).id))].slice(0,2) };
        }
        const guard = allies.map(getPrimaryUnit).filter(m => !ctx.protected.has(m.id))
          .sort((a,b) => a.hp + a.shield - b.hp - b.shield)[0];
        if (guard && can('guard') && (guard.hp < guard.maxHp || allies.length > 1)) return doSkill('guard', guard.id);
        break;
      }
      case 'swordsman':
        if (can('block') && !actor.blockActive && (danger || (actor.hp <= 12 && attack === 'basic_attack'))) return doSkill('block');
        break;
      case 'mage_apprentice':
        if (can('mini_lightning') && target.hp >= 14 && actor.hp > (level === 3 ? 14 : 10) && !danger && !base) return doSkill('mini_lightning', target.id);
        break;
      case 'flagbearer': {
        if (level === 3 && available.length >= 3 && can('rally_all')) {
          const hasBigCmd = available.some(f => f !== flag && getAliveMembers(f).some(m =>
            !m.confused && left(m) > (ctx.scheduled.has(m.id) ? 0 : 1) && m.atk >= 5));
          if (!hasBigCmd) return doSkill('rally_all');
        }
        if (can('command')) {
          const power = f => getAliveMembers(f).reduce((n,m) => {
            const normalDue = ctx.scheduled.has(m.id) ? 0 : 1;
            if (m.confused || left(m) <= normalDue || m.templateKey === 'flagbearer') return n;
            return n + m.atk * 3 + (speed.get(f) < speed.get(flag) ? 5 : 0);
          }, 0);
          const pick = available.filter(f => f !== flag && power(f) > 0).sort((a,b) => power(b)-power(a))[0];
          if (pick) return doSkill('command', pick.id);
        }
        if (available.length >= 2 && can('rally_all')) return doSkill('rally_all');
        if (can('rally_single')) return doSkill('rally_single');
        break;
      }
      case 'goblin':
        if (can('evade') && !actor.tempDodge && !flag.stealthed && (danger || (level >= 2 && actor.hp <= 8))) return doSkill('evade');
        break;
      case 'wolf':
        if (can('charge') && !actor.chargeNextRound && left(actor) === 1 && hp > actor.atk * 2 &&
          enemies.some(f => speed.get(f) >= speed.get(flag))) return doSkill('charge');
        break;
      case 'goblin_shaman': {
        const victims = pool.filter(f => !f.holyProtectedThisRound && !getPrimaryUnit(f).confused &&
          !ctx.controlled.has(getPrimaryUnit(f).id) && threat.get(f) > 0);
        if (level >= 2) victims.sort((a,b) => threat.get(b) - threat.get(a));
        if (can('chaos_magic') && victims.length) return doSkill('chaos_magic', getPrimaryUnit(victims[0]).id);
        break;
      }
      case 'jungle_boar': {
        const missing = m => m.maxHp - m.hp - (ctx.healing.get(m.id) || 0);
        const injured = allies.filter(f => f !== flag).map(getPrimaryUnit).filter(m => missing(m) > 0)
          .sort((a,b) => missing(b)/b.maxHp - missing(a)/a.maxHp)[0];
        if (injured) {
          for (const id of ['roast_pork_heavy','roast_pork_light']) {
            const sk = getSkillDef(actor, id);
            const cost = calcScaled(actor.maxHp, sk.selfCostRatio, game.config.rounding);
            if (can(id) && actor.hp > cost && missing(injured) > cost && (!danger || injured.hp < actor.hp - cost)) {
              return doSkill(id, injured.id);
            }
          }
        }
        break;
      }
    }
    if (attack !== 'basic_attack' && dmg(best, attack) > 0) return doSkill(attack, target.id);
    return basic;
  }

  function executeCombatMemberAction(game, actor, actorFlag, plan, nodeId, isCommandBonus = false) {
    if (!actor.alive || actorFlag.movedThisRound || actorFlag.retreatingThisRound) return false;
    if (actor.ap < 1) return false;

    if (actor.confused) {
      actor.confused = false;
      actor.ap = Math.max(0, actor.ap - 1);
      actor.combatParticipatedThisRound = true;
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

    let skill = getSkillDef(actor, plan.skillId);
    if (skill && actor.usedSkillsThisRound[getSkillUsageKey(skill)] >= skill.limitPerRound) {
      addSandboxLog(game, actor.name + ' 的「' + skill.name + '」已达上限，改为对原目标普攻。', actorFlag.side, nodeId, 'combat');
      plan = { ...plan, targets: (plan.targets || []).slice(0, 1) };
      skill = getSkillDef(actor, 'basic_attack');
    }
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
    if (fizzle) {
      actor.combatParticipatedThisRound = true;
      return true;
    }

    let targets = [...(plan.targets || [])];

    // 嘲讽改向（对不可见的隐形盾卫不生效；攻击大本营的普攻同样受嘲讽改向）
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
      actor.combatParticipatedThisRound = true;
      return true;
    }
    if (skill.id === 'evade') {
      actor.tempDodge = 2;
      actor.combatParticipatedThisRound = true;
      return true;
    }
    if (skill.id === 'charge') {
      actor.chargeNextRound = true;
      actor.combatParticipatedThisRound = true;
      return true;
    }
    if (skill.id === 'wind_chaser') {
      actor.windChaserThisRound = true;
      actor.combatParticipatedThisRound = true;
      return true;
    }
    if (skill.id === 'rally_all') {
      actor.combatParticipatedThisRound = true;
      if (!game.nextPhaseRallyAllByNode) game.nextPhaseRallyAllByNode = {};
      const key = `${nodeId}:${actorFlag.side}`;
      game.nextPhaseRallyAllByNode[key] = (game.nextPhaseRallyAllByNode[key] || 0) + 1;
      return true;
    }
    if (skill.id === 'rally_single') {
      actor.combatParticipatedThisRound = true;
      const res = getUnitAndFlag(game, targets[0]);
      if (res && res.unit.alive && res.flag.nodeId === nodeId && res.flag.side === actorFlag.side) {
        res.flag.members.forEach((m) => {
          if (!m.alive) return;
          m.ap += 1;
          m.rallySingleBuffs.push({ remainingRounds: 2 });
        });
      }
      return true;
    }
    if (skill.id === 'guard') {
      actor.combatParticipatedThisRound = true;
      const res = getUnitAndFlag(game, targets[0]);
      if (res && res.unit.alive && res.flag.nodeId === nodeId && res.flag.side === actorFlag.side) {
        res.unit.shield += actor.atk * 2;
      }
      return true;
    }
    if (skill.id === 'command') {
      actor.combatParticipatedThisRound = true;
      const targetFlag = getFlagById(game, targets[0]);
      if (!targetFlag || targetFlag.nodeId !== nodeId || targetFlag.side !== actorFlag.side) return true;
      getCommandEligibleMembers(game, targetFlag).forEach(m => {
        const subPlan = plan.bonusPlans?.[m.id];
        if (subPlan) executeCombatMemberAction(game, m, targetFlag, subPlan, nodeId, true);
      });
      return true;
    }
    if (skill.id === 'roast_pork_light' || skill.id === 'roast_pork_heavy') {
      actor.combatParticipatedThisRound = true;
      const res = getUnitAndFlag(game, targets[0]);
      const cost = calcScaled(actor.maxHp, skill.selfCostRatio, game.config.rounding);
      const heal = calcScaled(actor.maxHp, skill.healRatio, game.config.rounding);
      if (res && res.unit.alive && res.flag.nodeId === nodeId && res.flag.side === actorFlag.side && actor.hp >= cost) {
        actor.hp = Math.max(0, Math.round((actor.hp - cost) * 10) / 10);
        const actual = Math.min(heal, Math.max(0, res.unit.maxHp - res.unit.hp));
        res.unit.hp = Math.round((res.unit.hp + actual) * 10) / 10;
        if (actor.hp <= 0) handleUnitDeath(game, actor, actorFlag, null);
      }
      return true;
    }
    if (skill.id === 'mini_lightning') {
      actor.combatParticipatedThisRound = true;
      const res = getUnitAndFlag(game, targets[0]);
      if (res && res.unit.alive && res.flag.nodeId === nodeId && !res.flag.stealthed) {
        game.pendingLightnings.push({
          casterId: actor.id,
          casterSide: actorFlag.side,
          targetId: res.unit.id,
          castNodeId: nodeId,
          snapshotAtk: actor.atk,
          triggerRound: game.round + 1
        });
      }
      return true;
    }
    if (skill.id === 'pursuit') {
      actor.combatParticipatedThisRound = true;
      const stages = [3.0, 2.0, 1.0];
      let curTargetRes = getUnitAndFlag(game, targets[0]);
      for (let i = 0; i < stages.length; i++) {
        if (!actor.alive || !curTargetRes || !curTargetRes.unit.alive || curTargetRes.flag.nodeId !== nodeId || curTargetRes.flag.stealthed) break;
        const tSpd = getFlagEffectiveSpd(game, curTargetRes.flag, nodeId);
        const aSpd = getFlagEffectiveSpd(game, actorFlag, nodeId);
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
        refreshStealthForNode(game, nodeId);
        const nextPool = getNodeHostileFlags(game, nodeId, actorFlag.side);
        if (nextPool.length === 0) break;
        const pick = nextPool[Math.floor(nextRand(game) * nextPool.length)];
        curTargetRes = { flag: pick, unit: getPrimaryUnit(pick) };
      }
      return true;
    }

    // §4.4 & §4.3：指定目标已失效（离场/阵亡/隐形）时本行动直接落空，不自动跨目标随机改打；大本营仅接受普攻
    const baseSide = targets.length > 0 ? resolveBaseTargetSide(game, targets[0]) : null;
    if (baseSide && baseSide !== actorFlag.side) {
      if (skill.id === 'basic_attack') {
        applyBaseAttackHit(game, actor, actorFlag, baseSide, nodeId);
      } else {
        addSandboxLog(game, `⚠️ ${actor.name} 对大本营施放技能「${skill.name}」无效落空（大本营仅受普攻）。`, 'all', nodeId, 'combat');
      }
      return true;
    }

    const combat = game.combats[nodeId];
    const resolvedTargetResList = [];
    targets.forEach((tid) => {
      const res = getUnitAndFlag(game, tid);
      if (
        res &&
        res.unit.alive &&
        res.flag.nodeId === nodeId &&
        res.flag.side !== actorFlag.side &&
        !res.flag.stealthed &&
        !(res.flag.side === 'neutral' && combat && combat.neutralState === 'watching')
      ) {
        resolvedTargetResList.push(res);
      }
    });

    if (resolvedTargetResList.length === 0) {
      addSandboxLog(game, `💨 ${actor.name} 的「${skill.name}」目标已失效或不可见，本回合落空。`, 'all', nodeId, 'combat');
      return true;
    }

    resolvedTargetResList.forEach((res) => {
      if (!res.unit.alive) return;
      let mult = skill.multiplier;
      if (skill.id === 'bloodthirst' && res.unit.hp < res.unit.maxHp) mult = skill.injuredMultiplier;
      let ovAtk = null;
      if (actor.templateKey === 'knight' && actor.windChaserThisRound && getFlagEffectiveSpd(game, res.flag, nodeId) < getFlagEffectiveSpd(game, actorFlag, nodeId)) {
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

    if (sp.key === 'invisibility_spell') {
      const soloInCombat = isNodeInCombat(game, tf.nodeId) && getFlagsAtNode(game, tf.nodeId, spellPlan.side).length <= 1;
      if (soloInCombat || getPlayerFlags(game, spellPlan.side).length <= 1) {
        game.spells[spellPlan.side].used[spellPlan.spellKey] = true;
        tf.stealthed = false;
        addSandboxLog(game, `🌫️ ${getPrimaryUnit(tf).name} 独自在场，「隐形法术」无法进入隐形。`, spellPlan.side, tf.nodeId, 'magic');
        refreshStealthForNode(game, tf.nodeId);
        return;
      }
    }

    game.spells[spellPlan.side].used[spellPlan.spellKey] = true;
    if (sp.key === 'holy_talisman') {
      tf.holyProtectedThisRound = true;
      const magicText = `🧿 ${getPrimaryUnit(tf).name} 获得「神圣护符」保护至本回合末。`;
      addSandboxLog(game, magicText, spellPlan.side, tf.nodeId, 'magic');
      recordRoundEvent(game, {
        phase: 'magic',
        visibility: spellPlan.side,
        side: spellPlan.side,
        nodeId: tf.nodeId,
        icon: '🧿',
        text: magicText
      });
    } else if (sp.key === 'invisibility_spell') {
      tf.stealthed = true;
      const magicText = `🌫️ ${getPrimaryUnit(tf).name} 施放「隐形法术」，无法被攻击选中。`;
      addSandboxLog(game, magicText, spellPlan.side, tf.nodeId, 'magic');
      recordRoundEvent(game, {
        phase: 'magic',
        visibility: spellPlan.side,
        side: spellPlan.side,
        nodeId: tf.nodeId,
        icon: '🌫️',
        text: magicText
      });
      refreshStealthForNode(game, tf.nodeId);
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
    game.nextPhaseRallyAllByNode = {};
    game.stalemateHints = [];
    game.lastRoundEvents = [];

    // 记录同回合普通矿场常规/撤退终点抵达者
    const mineMoveArrivals = {};
    const mineRetreatArrivals = {};
    game.ordinaryMines.forEach((m) => {
      if (m.active) {
        mineMoveArrivals[m.id] = new Set();
        mineRetreatArrivals[m.id] = new Set();
      }
    });

    // 构建所有移动指令并按移速降序 + 固定 FIRST_PLAYER 执行
    const moveTasks = [];
    ['blue', 'red'].forEach((side) => {
      getPlayerFlags(game, side).forEach((f) => {
        f.participatedCombatId = null;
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

      // §4.2 双向对向换格交错拦截：先手敌军已在本格落脚迎敌时，后手方尚未起步的原定移动直接取消并视为原地留守应战
      const interceptedBeforeStart = game.flags.some(
        (of) => of.nodeId === flag.nodeId && isFlagAlive(of) && of.side !== flag.side
      );
      if (interceptedBeforeStart) {
        const interceptText = `⚔️ ${getPrimaryUnit(flag).name} 原定离开 ${flag.nodeId}，因敌军先手迎面进格而原地拦截应战。`;
        addSandboxLog(game, interceptText, 'all', flag.nodeId, 'move');
        recordRoundEvent(game, {
          phase: 'move',
          side: flag.side,
          fromNodeId: flag.nodeId,
          toNodeId: flag.nodeId,
          nodeId: flag.nodeId,
          path: [flag.nodeId],
          icon: '🛑',
          text: interceptText
        });
        return;
      }

      const maxSteps = getFlagMoveRange(flag);
      const enemySide = flag.side === 'blue' ? 'red' : 'blue';
      const enemyBaseNode = game.bases[enemySide].nodeId;
      const startNode = flag.nodeId;
      const pathTaken = [startNode];
      let curNode = flag.nodeId;
      let stoppedByHostile = false;

      for (let step = 0; step < Math.min(maxSteps, path.length); step++) {
        const nxt = path[step];
        if (!MapMod.ADJ[curNode].includes(nxt)) break;
        curNode = nxt;
        pathTaken.push(curNode);
        flag.nodeId = curNode;
        flag.movedThisRound = true;
        computeAllVisions(game);

        // 进入敌方玩家、存活中立守军或敌方大本营所在格：立刻停步并丧失剩余步数与当回合行动权
        const hasHostile = game.flags.some((of) => of.nodeId === curNode && isFlagAlive(of) && of.side !== flag.side);
        if (hasHostile || curNode === enemyBaseNode) {
          stoppedByHostile = true;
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

      if (flag.movedThisRound) {
        const moveText = stoppedByHostile
          ? `${getPrimaryUnit(flag).name} 由 ${startNode} 行军至 ${curNode}（遇敌停步）`
          : `${getPrimaryUnit(flag).name} 由 ${startNode} 行军至 ${curNode}`;
        recordRoundEvent(game, {
          phase: 'move',
          side: flag.side,
          fromNodeId: startNode,
          toNodeId: curNode,
          nodeId: curNode,
          path: pathTaken,
          icon: stoppedByHostile ? '⚔️' : '🚩',
          text: moveText
        });
      }

      // §5.1 仅在移动终点判定是否抵达普通矿场（路过不触发）
      if (flag.movedThisRound) {
        const endMine = game.ordinaryMines.find((m) => m.active && m.nodeId === flag.nodeId);
        if (endMine) {
          mineMoveArrivals[endMine.id].add(flag.side);
        }
      }
    });

    computeAllVisions(game);

    // Stage 5B：普通矿场同回合终点抵达待确认首笔收入（撤退终点确定后复核）
    const provisionalMineClaims = [];
    game.ordinaryMines.forEach((m) => {
      if (!m.active) return;
      const arrivals = mineMoveArrivals[m.id];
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
        if (!enemyPresent && m.owner === null && !m.contested && m.remainingPayouts > 0) {
          m.owner = side;
          m.contested = false;
          game.elixir[side] += 2;
          m.remainingPayouts -= 1;
          m.totalPaid += 2;
          if (game.mineElixirEarned && (side === 'blue' || side === 'red')) {
            game.mineElixirEarned[side] += 2;
          }
          if (game.capturedNodes && (side === 'blue' || side === 'red')) {
            game.capturedNodes[side === 'blue' ? 'blueMines' : 'redMines'] += 1;
          }
          provisionalMineClaims.push({ mineId: m.id, side, amount: 2 });
          const mineText = `⛏️ ${side === 'blue' ? '蓝方' : '红方'}独自抵达新矿场(${m.nodeId}) 记入待确认 +2 圣水（剩余 ${m.remainingPayouts} 次）。`;
          addSandboxLog(game, mineText, 'all', m.nodeId, 'quest');
          recordRoundEvent(game, {
            phase: 'mine',
            visibility: 'all',
            side,
            nodeId: m.nodeId,
            icon: '⛏️',
            text: mineText
          });
        } else if (!enemyPresent && m.owner !== side) {
          m.owner = side;
          m.contested = false;
        }
      }
    });

    // 确定交战节点与战斗边界编号（PvP 转为 PvE 视为新场次）
    const combatNodes = new Set();
    MapMod.NODE_IDS.forEach((nid) => {
      const b = getFlagsAtNode(game, nid, 'blue').length > 0;
      const r = getFlagsAtNode(game, nid, 'red').length > 0;
      const n = getFlagsAtNode(game, nid, 'neutral').length > 0;
      const factionCount = (b ? 1 : 0) + (r ? 1 : 0) + (n ? 1 : 0);
      const blueOnRedBase = b && nid === game.bases.red.nodeId && game.bases.red.hp !== null && game.bases.red.hp > 0;
      const redOnBlueBase = r && nid === game.bases.blue.nodeId && game.bases.blue.hp !== null && game.bases.blue.hp > 0;
      if (factionCount >= 2 || blueOnRedBase || redOnBlueBase) {
        combatNodes.add(nid);
      } else if (game.combats[nid]) {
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

    // Stage 5C：逐节点结算同格战斗（含 TOWER_SHIELD_PHASE、萨满首次战斗标记与三方守军观望）
    combatNodes.forEach((nid) => {
      const hasBlueInit = getFlagsAtNode(game, nid, 'blue').length > 0;
      const hasRedInit = getFlagsAtNode(game, nid, 'red').length > 0;
      const hasNeutralInit = getFlagsAtNode(game, nid, 'neutral').length > 0;
      const modeNow = (hasBlueInit && hasRedInit)
        ? (hasNeutralInit ? 'pvp_with_neutral' : 'pvp')
        : (hasNeutralInit && (hasBlueInit || hasRedInit))
          ? 'pve'
          : 'siege';

      let combat = game.combats[nid];
      if (!combat || ((combat.lastMode === 'pvp' || combat.lastMode === 'pvp_with_neutral') && modeNow === 'pve')) {
        game.seq += 1;
        combat = {
          combatId: `combat_${nid}_${game.seq}`,
          nodeId: nid,
          towerShieldTriggered: false,
          neutralState: 'garrisoned',
          lastMode: modeNow,
          hpLostThisRound: false,
          zeroLossStreak: 0,
          lastFactionSig: ''
        };
        game.combats[nid] = combat;
      } else {
        combat.lastMode = modeNow;
        combat.hpLostThisRound = false;
      }

      // 记录本格参战小旗所属的战斗场次编号（用于吞食与标记范围校验）
      game.flags.forEach((f) => {
        if (f.nodeId === nid && isFlagAlive(f)) {
          f.participatedCombatId = combat.combatId;
        }
      });

      refreshStealthForNode(game, nid);
      refreshLoneHeroForNode(game, nid);
      refreshFlagbearerInspire(game, nid);

      // 哨塔开战护盾：仅针对开战时在场且塔归属于玩家方的在场参战小旗发放 1 次 +5 护盾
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
        const shieldText = `🛡️ [${TOWER_SHIELD_PHASE}] 哨塔(${nid}) 庇护 ${towerHere.owner === 'blue' ? '蓝方' : '红方'}在场参战单位获得 +5 护盾（每场限一次）。`;
        addSandboxLog(game, shieldText, 'all', nid, 'combat');
        recordRoundEvent(game, {
          phase: 'combat',
          side: towerHere.owner,
          nodeId: nid,
          icon: '🗼',
          text: shieldText
        });
      }

      // §7.3 哥布林萨满生涯首次进入战斗时，向本格当时可见的非守军敌方单位施加标记
      ['blue', 'red'].forEach((sSide) => {
        getFlagsAtNode(game, nid, sSide).forEach((sf) => {
          sf.members.forEach((shaman) => {
            if (!shaman.alive || shaman.templateKey !== 'goblin_shaman' || shaman.hasUsedMark) return;
            const enemyPlayerFlags = getNodeHostileFlags(game, nid, sSide).filter((hf) => hf.side !== 'neutral');
            if (enemyPlayerFlags.length === 0) return;
            shaman.hasUsedMark = true;
            enemyPlayerFlags.forEach((hf) => {
              hf.members.forEach((em) => {
                if (em.alive) {
                  em.goblinMarkList.push({
                    shamanId: shaman.id,
                    shamanSide: sSide,
                    combatId: combat.combatId
                  });
                }
              });
            });
          });
        });
      });

      let safetyRounds = 0;
      let spellsExecutedAtNode = false;
      while (safetyRounds < 12) {
        safetyRounds += 1;
        refreshStealthForNode(game, nid);
        refreshLoneHeroForNode(game, nid);
        refreshFlagbearerInspire(game, nid);

        const hasBlue = getFlagsAtNode(game, nid, 'blue').length > 0;
        const hasRed = getFlagsAtNode(game, nid, 'red').length > 0;
        const hasNeutral = getFlagsAtNode(game, nid, 'neutral').length > 0;

        if (hasBlue && hasRed && hasNeutral) {
          combat.neutralState = 'watching';
        } else if (hasNeutral && (hasBlue || hasRed)) {
          combat.neutralState = 'fighting';
        }

        const enemyBaseSide = nid === game.bases.red.nodeId ? 'red' : nid === game.bases.blue.nodeId ? 'blue' : null;
        const canSiegeBase = Boolean(
          enemyBaseSide &&
          game.bases[enemyBaseSide].hp !== null &&
          game.bases[enemyBaseSide].hp > 0 &&
          ((enemyBaseSide === 'red' && hasBlue) || (enemyBaseSide === 'blue' && hasRed))
        );
        const activeSideCount = (hasBlue ? 1 : 0) + (hasRed ? 1 : 0) + (hasNeutral && combat.neutralState === 'fighting' ? 1 : 0);
        if (activeSideCount < 2 && !canSiegeBase) break;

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

        const contexts = new Map();
        const bySpeed = sortBySpeedAndFixedFirstPlayer(game, nodeFlags,
          f => getFlagEffectiveSpd(game, f, nid), f => f.side, f => f.orderIndex);
        bySpeed.forEach((f) => {
          if (!contexts.has(f.side)) contexts.set(f.side, makeCombatPlan(game, f.side, nid));
          const ctx = contexts.get(f.side);
          f.members.forEach((m) => {
            if (!m.alive || m.ap <= 0) return;
            const chosen = chooseCombatActionForMember(game, m, f, nid, ctx);
            if (!chosen) return;
            const plan = { ...chosen };
            reserveAction(game, m, f, plan, ctx);
            if (plan.skillId === 'command') {
              // 冻结子行动。每位成员为尚未排入队列的常规行动保留 1 点攻速。
              plan.bonusPlans = {};
              const target = ctx.available.find(a => a !== f && a.id === plan.targets[0]);
              if (target) getCommandEligibleMembers(game, target).forEach(member => {
                const used = ctx.spent.get(member.id) || 0;
                const normalDue = ctx.scheduled.has(member.id) ? 0 : 1;
                if (member.ap <= used + normalDue) return;
                const sub = chooseCombatActionForMember(game, member, target, nid, ctx, true);
                if (!sub) return;
                plan.bonusPlans[member.id] = sub;
                reserveAction(game, member, target, sub, ctx);
              });
            }
            ctx.scheduled.add(m.id);
            queueItems.push({
              kind: 'unit',
              actor: m,
              flag: f,
              side: f.side,
              spd: getFlagEffectiveSpd(game, f, nid),
              orderIndex: f.orderIndex,
              isTauntPriority: !m.isRider && plan.skillId === 'taunt' && !m.confused,
              plan
            });
          });
        });

        if (queueItems.length === 0) break;

        // 排序：嘲讽先制优先于普通单位；法术按真实移速与嘲讽/单位比拼；同速固定 FIRST_PLAYER 先手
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

        // 全体助阵：仅对当前战斗同格己方存活单位补发攻速
        ['blue', 'red'].forEach((s) => {
          const key = `${nid}:${s}`;
          const cnt = game.nextPhaseRallyAllByNode[key] || 0;
          if (cnt > 0) {
            game.nextPhaseRallyAllByNode[key] = 0;
            getFlagsAtNode(game, nid, s).forEach((af) => {
              af.members.forEach((m) => {
                if (m.alive) m.ap += cnt;
              });
            });
          }
        });

        if (!anyActed) break;
      }

      refreshStealthForNode(game, nid);
      refreshLoneHeroForNode(game, nid);
      refreshFlagbearerInspire(game, nid);
    });
    game.nextPhaseRallyAllByNode = {};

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
      const maxSteps = getFlagMoveRange(flag);
      const enemySide = flag.side === 'blue' ? 'red' : 'blue';
      const enemyBaseNode = game.bases[enemySide].nodeId;
      const retreatPathTaken = [originNode];
      let curNode = flag.nodeId;
      let didRetreatStep = false;
      let retreatStopped = false;

      for (let step = 0; step < Math.min(maxSteps, flag.retreatPath.length); step++) {
        const nxt = flag.retreatPath[step];
        if (!MapMod.ADJ[curNode].includes(nxt)) break;
        curNode = nxt;
        retreatPathTaken.push(curNode);
        flag.nodeId = curNode;
        didRetreatStep = true;
        computeAllVisions(game);
        const hasHostile = game.flags.some((of) => of.nodeId === curNode && isFlagAlive(of) && of.side !== flag.side);
        if (hasHostile || curNode === enemyBaseNode) {
          retreatStopped = true;
          addSandboxLog(game, `🏃 ${getPrimaryUnit(flag).name} 脱战后行至 ${curNode} 遇敌停步，下一回合开战。`, 'all', curNode, 'move');
          break;
        }
      }

      if (didRetreatStep) {
        recordRoundEvent(game, {
          phase: 'retreat',
          side: flag.side,
          fromNodeId: originNode,
          toNodeId: curNode,
          nodeId: curNode,
          path: retreatPathTaken,
          icon: '🏃',
          text: `${getPrimaryUnit(flag).name} 从 ${originNode} 脱战至 ${curNode}${retreatStopped ? '（遇敌停步）' : ''}`
        });
        const endMine = game.ordinaryMines.find((m) => m.active && m.nodeId === flag.nodeId);
        if (endMine) mineRetreatArrivals[endMine.id].add(flag.side);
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

    // §5.2 移动与撤退终点全部落定后校验：撤退导致敌方同回合落脚同一新矿则撤销待确认 +2
    provisionalMineClaims.forEach((claim) => {
      const m = game.ordinaryMines.find((item) => item.id === claim.mineId);
      if (!m) return;
      const enemySide = claim.side === 'blue' ? 'red' : 'blue';
      const enemyAtEnd = getFlagsAtNode(game, m.nodeId, enemySide).length > 0 || mineRetreatArrivals[m.id]?.has(enemySide);
      if (enemyAtEnd) {
        game.elixir[claim.side] = Math.max(0, game.elixir[claim.side] - claim.amount);
        m.remainingPayouts += 1;
        m.totalPaid = Math.max(0, m.totalPaid - claim.amount);
        if (game.mineElixirEarned && (claim.side === 'blue' || claim.side === 'red')) {
          game.mineElixirEarned[claim.side] = Math.max(0, game.mineElixirEarned[claim.side] - claim.amount);
        }
        m.owner = null;
        m.contested = true;
        addSandboxLog(
          game,
          `⚔️ 敌方脱战终点亦停于矿场(${m.nodeId})，撤销 ${claim.side === 'blue' ? '蓝方' : '红方'}本回合待确认 +2 圣水并恢复争夺状态。`,
          'all',
          m.nodeId,
          'quest'
        );
      }
    });

    // 处理脱战独自落点新矿的首笔占领
    game.ordinaryMines.forEach((m) => {
      if (!m.active || m.owner !== null || m.contested || m.remainingPayouts <= 0) return;
      const retArr = mineRetreatArrivals[m.id];
      const moveArr = mineMoveArrivals[m.id];
      if (retArr && retArr.size === 1 && (!moveArr || moveArr.size === 0)) {
        const side = Array.from(retArr)[0];
        const enemySide = side === 'blue' ? 'red' : 'blue';
        if (getFlagsAtNode(game, m.nodeId, enemySide).length === 0) {
          m.owner = side;
          game.elixir[side] += 2;
          m.remainingPayouts -= 1;
          m.totalPaid += 2;
          if (game.mineElixirEarned && (side === 'blue' || side === 'red')) {
            game.mineElixirEarned[side] += 2;
          }
          const mineRetText = `⛏️ ${side === 'blue' ? '蓝方' : '红方'}脱战终点停于新矿场(${m.nodeId})，控制并获得 +2 圣水！`;
          addSandboxLog(game, mineRetText, 'all', m.nodeId, 'quest');
          recordRoundEvent(game, {
            phase: 'mine',
            visibility: 'all',
            side,
            nodeId: m.nodeId,
            icon: '⛏️',
            text: mineRetText
          });
        }
      }
    });

    // 同步清理所有脱离交战的 combat 节点，以及滞留提示检查
    Object.keys(game.combats).forEach((nid) => {
      const c = game.combats[nid];
      const b = getFlagsAtNode(game, nid, 'blue').length > 0;
      const r = getFlagsAtNode(game, nid, 'red').length > 0;
      const n = getFlagsAtNode(game, nid, 'neutral').length > 0;
      const blueOnRedBase = b && nid === game.bases.red.nodeId && game.bases.red.hp !== null && game.bases.red.hp > 0;
      const redOnBlueBase = r && nid === game.bases.blue.nodeId && game.bases.blue.hp !== null && game.bases.blue.hp > 0;
      if (((b ? 1 : 0) + (r ? 1 : 0) + (n ? 1 : 0)) < 2 && !blueOnRedBase && !redOnBlueBase) {
        delete game.combats[nid];
      } else {
        const sig = `${b ? 1 : 0}${r ? 1 : 0}${n ? 1 : 0}`;
        if (!c.hpLostThisRound && c.lastFactionSig === sig) {
          c.zeroLossStreak = (c.zeroLossStreak || 0) + 1;
        } else {
          c.zeroLossStreak = c.hpLostThisRound ? 0 : 1;
          c.lastFactionSig = sig;
        }
        if (c.zeroLossStreak >= 2) {
          game.stalemateHints.push({ nodeId: nid, combatId: c.combatId, streak: c.zeroLossStreak });
          addSandboxLog(
            game,
            `⏳ 节点 ${nid} 已连续 ${c.zeroLossStreak} 回合交战零减血且交战方未变，提示可考虑主动脱战或换路。`,
            'all',
            nid,
            'combat'
          );
        }
      }
    });

    // 清除已结束战斗或已脱离原战斗节点的萨满旧标记，防止误跨战斗触发
    game.flags.forEach((f) => {
      const combatIdAtFlagNode = game.combats[f.nodeId]?.combatId || null;
      f.members.forEach((m) => {
        if (m.goblinMarkList && m.goblinMarkList.length > 0) {
          m.goblinMarkList = m.goblinMarkList.filter(
            (mk) => combatIdAtFlagNode && mk.combatId === combatIdAtFlagNode
          );
        }
      });
    });

    // Stage 7：回合结束（矿场额度与 X+2 补刷、隐秘矿双灭 0 奖、哨塔易主、同格战斗限定训练与吞食、最终胜负）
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
      } else {
        m.contested = false;
      }

      if (m.remainingPayouts <= 0) {
        m.active = false;
        if (!game.mineRespawnQueue.some((q) => q.sourceMineId === m.id)) {
          game.mineRespawnQueue.push({
            respawnAtRound: game.round + 2,
            sourceMineId: m.id
          });
          addSandboxLog(
            game,
            `⛏️ 矿场(${m.nodeId}) 额度耗尽并于第 ${game.round} 回合末消失，将于第 ${game.round + 2} 回合初异地补刷。`,
            'all',
            m.nodeId,
            'quest'
          );
        }
      }
    });

    // 隐秘废弃矿场：仅当清剿方单方存活在场时发 +8 费；若清剿方与守军同时全灭则 0 奖励移除
    game.hiddenMines.forEach((hm) => {
      if (!hm.active) return;
      const aliveGuardians = hm.guardianFlagIds.filter((gid) => isFlagAlive(getFlagById(game, gid)));
      if (aliveGuardians.length === 0) {
        hm.active = false;
        const blueHere = getFlagsAtNode(game, hm.nodeId, 'blue').length > 0;
        const redHere = getFlagsAtNode(game, hm.nodeId, 'red').length > 0;
        if (blueHere && !redHere) {
          game.elixir.blue += 8;
          if (game.mineElixirEarned) game.mineElixirEarned.blue += 8;
          addSandboxLog(game, `🗝️ 蓝方清剿了隐秘废弃矿场(${hm.nodeId})的全部守军，获得 +8 圣水（矿场消失，不再补刷）！`, 'all', hm.nodeId, 'quest');
          recordRoundEvent(game, {
            phase: 'mine',
            visibility: 'all',
            side: 'blue',
            nodeId: hm.nodeId,
            icon: '🗝️',
            text: `蓝方清剿隐秘废弃矿场(${hm.nodeId})获得 +8 圣水`
          });
        } else if (redHere && !blueHere) {
          game.elixir.red += 8;
          if (game.mineElixirEarned) game.mineElixirEarned.red += 8;
          addSandboxLog(game, `🗝️ 红方清剿了隐秘废弃矿场(${hm.nodeId})的全部守军，获得 +8 圣水（矿场消失，不再补刷）！`, 'all', hm.nodeId, 'quest');
          recordRoundEvent(game, {
            phase: 'mine',
            visibility: 'all',
            side: 'red',
            nodeId: hm.nodeId,
            icon: '🗝️',
            text: `红方清剿隐秘废弃矿场(${hm.nodeId})获得 +8 圣水`
          });
        } else {
          addSandboxLog(game, `🗝️ 隐秘废弃矿场(${hm.nodeId})守军与清剿方同时全灭，矿场消失且无人获得奖励。`, 'all', hm.nodeId, 'quest');
        }
      }
    });

    // 哨塔占领与易主（守军永不重生，易主不发护盾）
    game.watchtowers.forEach((t) => {
      if (!t.active) return;
      const aliveGuards = t.guardianFlagIds.filter((gid) => isFlagAlive(getFlagById(game, gid)));
      if (aliveGuards.length > 0) return;

      const blueHere = getFlagsAtNode(game, t.nodeId, 'blue').length > 0;
      const redHere = getFlagsAtNode(game, t.nodeId, 'red').length > 0;
      if (blueHere && !redHere && t.owner !== 'blue') {
        t.owner = 'blue';
        if (game.capturedNodes) game.capturedNodes.blueTower = true;
        addSandboxLog(game, `🗼 蓝方控制了哨塔(${t.nodeId})，获得单向侦察与塔盾庇护！`, 'all', t.nodeId, 'quest');
      } else if (redHere && !blueHere && t.owner !== 'red') {
        t.owner = 'red';
        if (game.capturedNodes) game.capturedNodes.redTower = true;
        addSandboxLog(game, `🗼 红方控制了哨塔(${t.nodeId})，获得单向侦察与塔盾庇护！`, 'all', t.nodeId, 'quest');
      }
    });

    // §7.2 剑士被动「训练」：仅本轮实际出手参与非大本营单位战斗的存活剑士 +1 攻击
    ['blue', 'red'].forEach((side) => {
      getPlayerFlags(game, side).forEach((f) => {
        f.members.forEach((m) => {
          if (m.alive && m.templateKey === 'swordsman' && m.combatParticipatedThisRound) {
            m.atk += 1;
            m.trainingStacks += 1;
          }
        });
      });
    });

    // §7.2 食人魔被动「吞食」：按移速与固定先手顺序逐只选取同格且同场战斗的阵亡尸体，已吞食的移出池子
    const aliveOgreEntries = [];
    ['blue', 'red'].forEach((side) => {
      getPlayerFlags(game, side).forEach((f) => {
        f.members.forEach((ogre) => {
          if (ogre.alive && ogre.templateKey === 'ogre') {
            aliveOgreEntries.push({ ogre, flag: f });
          }
        });
      });
    });
    const sortedOgres = sortBySpeedAndFixedFirstPlayer(
      game,
      aliveOgreEntries,
      (e) => getFlagEffectiveSpd(game, e.flag),
      (e) => e.flag.side,
      (e) => e.flag.orderIndex
    );
    sortedOgres.forEach(({ ogre, flag }) => {
      if (!flag.participatedCombatId) return;
      const cap = Math.floor(ogre.initialMaxHp * 0.2);
      const sameCombatCorpses = game.fallenThisRound
        .filter((rec) => rec.nodeId === flag.nodeId && rec.combatId && rec.combatId === flag.participatedCombatId)
        .map((rec) => getUnitAndFlag(game, rec.unitId))
        .filter((res) => res && !res.unit.alive && !res.unit.devoured);
      if (sameCombatCorpses.length === 0) return;
      const best = [...sameCombatCorpses].sort((a, c) => c.unit.maxHp - a.unit.maxHp)[0];
      best.unit.devoured = true;
      const gain = Math.min(cap, calcScaled(best.unit.maxHp || best.unit.initialMaxHp, 0.5, game.config.rounding));
      modifyMaxHp(game, ogre, flag, gain, null);
    });

    refreshFlagbearerInspire(game);
    refreshStealthStates(game);
    refreshLoneHeroStates(game);
    computeAllVisions(game);
    checkAndFinalizeVictory(game);
    return game;
  }

  function hasEffectiveForce(game, side) {
    if (getPlayerFlags(game, side).length > 0) return true;
    return (game.pendingSummons || []).some((s) => s.side === side);
  }

  function checkAndFinalizeVictory(game) {
    const blueForceAlive = hasEffectiveForce(game, 'blue');
    const redForceAlive = hasEffectiveForce(game, 'red');
    const blueBaseAlive = game.bases.blue.hp === null || game.bases.blue.hp > 0;
    const redBaseAlive = game.bases.red.hp === null || game.bases.red.hp > 0;

    const blueWins = !redForceAlive || !redBaseAlive;
    const redWins = !blueForceAlive || !blueBaseAlive;

    if (blueWins && redWins) {
      game.stage = 'finished';
      game.winner = 'draw';
      game.victoryReason = '双方同时满足胜利条件（裁定为平局/待定）';
      return true;
    }
    if (blueWins) {
      game.stage = 'finished';
      game.winner = 'blue';
      game.victoryReason = !redBaseAlive ? '摧毁了哥布林大本营 G' : '消灭了敌方全部有效战力';
      return true;
    }
    if (redWins) {
      game.stage = 'finished';
      game.winner = 'red';
      game.victoryReason = !blueBaseAlive ? '摧毁了人类大本营 H' : '消灭了敌方全部有效战力';
      return true;
    }
    return false;
  }

  // =========================================================
  // 沙盘 AI（增援、调兵抢矿抢塔、撤退保核、法术）
  // =========================================================
  // 战略层只从己方视野取敌情。空城受击时依据己方生命变化发出告警。
  function readFront(game, side, level) {
    const enemy = side === 'red' ? 'blue' : 'red';
    const home = game.bases[side].nodeId;
    const goal = game.bases[enemy].nodeId;
    const view = getPublicViewForSide(game, side);
    const dist = MapMod.getStaticDistance;
    const contacts = [];
    for (const node of Object.values(view.nodes)) {
      const count = node.enemyInfo.filter(e => e.side === enemy).reduce((n,e) => n + (e.flagCount || 1), 0);
      if (count) contacts.push({ id: node.nodeId, count, distance: dist(node.nodeId, home) });
    }
    contacts.sort((a,b) => a.distance - b.distance || b.count - a.count);
    game.aiMemory ||= {};
    const memory = game.aiMemory[side] ||= { hp: game.bases[side].maxHp, alarmUntil: 0, quiet: 0 };
    const hit = game.bases[side].hp < memory.hp;
    const nearest = contacts[0];
    const radius = [0, 2, 3, 5][level];
    const approaching = nearest && memory.lastDistance != null && nearest.distance < memory.lastDistance;
    memory.lastDistance = nearest?.distance;
    const isGenuineThreat = c =>
      c.distance <= 3 ||
      (level === 3
        ? (c.distance <= radius && c.count >= 3 && (approaching || c.distance <= 4))
        : (c.distance <= radius && approaching && c.count > 1));
    const imminent = contacts.some(isGenuineThreat);
    const pressure = contacts.filter(isGenuineThreat).reduce((n,c) => n + c.count, 0);
    if (hit || imminent) memory.alarmUntil = game.round + (level === 3 && (hit || pressure >= 3) ? 1 : 0);
    memory.hp = game.bases[side].hp;
    memory.quiet = hit || imminent ? 0 : memory.quiet + 1;
    return { level, side, home, goal, view, contacts, memory, hit, pressure,
      danger: memory.alarmUntil >= game.round, siege: hit || nearest?.distance === 0 };
  }

  function reinforce(game, front) {
    const { home, side, danger, siege, level } = front;
    const defending = danger || siege;
    const budget = game.elixir[side];
    const troops = getPlayerFlags(game, side);
    const local = troops.filter(f => f.nodeId === home);
    const count = k => local.flatMap(getAliveMembers).filter(m => m.templateKey === k).length;
    let support = troops.flatMap(getAliveMembers).filter(m => m.templateKey === 'goblin_shaman').length;
    let flagCount = troops.flatMap(getAliveMembers).filter(m => m.templateKey === 'flagbearer').length;
    const reserve = !defending && level > 0 && troops.length > 3 && game.round < 10 ? 2 : 0;
    const hasForce = troops.length > 2;
    const besieging = front.contacts.some(c => c.id === front.goal && c.count >= 3);
    const cap = level === 0
      ? (siege ? 1 : (game.round % 4 === 0 && troops.length < 4 ? 1 : 0))
      : defending
        ? Math.floor(budget / 2)
        : level === 3 && besieging
          ? Math.min(5, Math.floor(budget / 3))
          : 2;
    for (let i = 0; i < cap; i++) {
      const cash = game.elixir[side] - reserve;
      if (cash < 2 || (!defending && cash < 4 && troops.length > 2)) break;
      let pick;
      if (level === 0 && !siege) {
        pick = cash >= 3 ? (game.round % 2 === 0 ? 'swordsman' : 'wolf') : 'goblin';
      } else if (besieging && !defending && hasForce && cash >= 4) {
        const army = getPlayerFlags(game, side);
        const raiders = army.filter(f => getPrimaryUnit(f).templateKey === 'knight').length;
        const tanks = army.filter(f => getPrimaryUnit(f).templateKey === 'jungle_boar').length;
        if (level === 3 && flagCount === 0 && cash >= 4 && army.length >= 6) {
          pick = 'flagbearer';
        } else if (level === 3 && support < 2 && cash >= 4 && army.length >= 5) {
          pick = 'goblin_shaman';
        } else if (level >= 1 && raiders < 2 && army.length >= 5) {
          if (cash < 6) break;
          pick = 'knight';
        } else if (tanks * 3 < army.length) pick = 'jungle_boar';
        else if (cash >= 6) pick = 'ogre';
        else pick = support === 0 ? 'goblin_shaman' : 'swordsman';
      } else if (defending && count('shieldbearer') < (level === 3 ? 2 : 1) && cash >= 3 && (siege || level >= 2)) pick = 'shieldbearer';
      else if (level >= 2 && cash >= 4 && support === 0) pick = 'goblin_shaman';
      else if (cash >= 6) pick = level === 0 || defending ? 'ogre' : 'knight';
      else if (cash >= 4) pick = defending && support === 0 ? 'goblin_shaman' : 'jungle_boar';
      else pick = cash >= 3 ? 'swordsman' : 'goblin';
      const purchase = buyUnit(game, side, pick);
      if (!purchase.ok) break;
      if (pick === 'goblin_shaman') support++;
      if (pick === 'flagbearer') flagCount++;
      local.push(purchase.flag);
    }
    if (level >= 2 && !besieging && !isNodeInCombat(game, home)) {
      const riders = local.filter(f => f.members.length === 1 && !isMountTemplate(getPrimaryUnit(f).templateKey))
        .sort((a,b) => getPrimaryUnit(b).cost - getPrimaryUnit(a).cost);
      for (const mount of local.filter(f => isMountTemplate(getPrimaryUnit(f).templateKey))) {
        for (const rider of riders) {
          if (mount.members.length > getMountCapacity(getPrimaryUnit(mount).templateKey)) break;
          if (game.flags.includes(rider)) mountRiderOnFlag(game, side, mount.id, rider.id);
        }
      }
    }
    if (level && game.elixir[side] > 0 && !defending) {
      for (const key of ['holy_talisman', 'invisibility_spell']) {
        if (!game.spells[side].owned.includes(key) && game.elixir[side] >= SPELLS[key].cost) buySpell(game, side, key);
      }
    }
  }

  function chooseRetreat(game, front, f) {
    const { side, level, home, goal, contacts } = front;
    const host = getPrimaryUnit(f);
    if (level < 2 || f.nodeId === home || f.nodeId === goal || host.hp > host.maxHp * 0.38 ||
        !canFlagRetreat(game, f).ok) return null;
    const enemies = getNodeHostileFlags(game, f.nodeId, side);
    const friends = getFlagsAtNode(game, f.nodeId, side);
    if (!enemies.length || friends.length <= 1) return null;
    // 走之前仍承受整轮攻击。可斩杀、要保护骑手、或敌人能在撤走前集火击杀时留战。
    const burst = getAliveMembers(f).reduce((n,m) => n + 3 * m.atk, 0);
    if (enemies.some(e => getPrimaryUnit(e).hp + getPrimaryUnit(e).shield <= burst)) return null;
    const risk = enemies.reduce((n,e) => n + combatThreat(e), 0);
    if (!f.stealthed && (risk >= host.hp + host.shield || f.members.length > 1)) return null;
    const dist = MapMod.getStaticDistance;
    const legal = getLegalMoveTargets(game, f);
    const safe = Object.keys(legal).filter(id => dist(id,home) < dist(f.nodeId,home) &&
      !front.view.nodes[id].enemyInfo.length && !contacts.some(c => dist(c.id,id) < 2));
    safe.sort((a,b) => dist(a,home) - dist(b,home));
    return safe.length ? legal[safe[0]] : null;
  }

  function chooseFieldSpells(game, front, flags) {
    const { side, home, level } = front;
    if (level === 0) return;
    if (!game.spells[side].owned.some(k => !game.spells[side].used[k])) return;
    const choices = { holy_talisman: [], invisibility_spell: [] };
    for (const f of flags) {
      if (!isNodeInCombat(game, f.nodeId) || game.orders[side].flags[f.id]?.type === 'retreat') continue;
      if (level === 0 && f.nodeId !== home) continue;
      const foes = getNodeHostileFlags(game, f.nodeId, side);
      if (!foes.length) continue;
      const allies = getFlagsAtNode(game, f.nodeId, side);
      const risk = foes.reduce((n,e) => n + combatThreat(e), 0);
      const value = getAliveMembers(f).reduce((n,m) => n + m.cost + m.atk, 0);
      const priority = value + risk * 0.3 + (f.nodeId === home ? 15 : 0);
      const debuff = foes.some(e => getAliveMembers(e).some(m => m.ap && !m.confused &&
        ['shieldbearer','goblin_shaman','goblin','mage_apprentice'].includes(m.templateKey)));
      if (debuff && !f.stealthed) choices.holy_talisman.push({f, score: priority});
      const stealthWorth = level === 3
        ? (foes.length >= 2 || f.nodeId === home || f.nodeId === front.goal)
        : (level < 2 || risk >= 14 || f.nodeId === home);
      if (!f.stealthed && allies.length > 1 && getPrimaryUnit(f).templateKey !== 'shieldbearer' && stealthWorth) {
        const carryBonus = ['goblin_shaman','flagbearer','ogre','knight'].includes(getPrimaryUnit(f).templateKey) ? 10 : 0;
        choices.invisibility_spell.push({f, score: priority + carryBonus - getPrimaryUnit(f).hp * 0.1});
      }
    }
    let hidden = null;
    for (const key of ['invisibility_spell','holy_talisman']) {
      if (!game.spells[side].owned.includes(key) || game.spells[side].used[key]) continue;
      for (const {f} of choices[key].sort((a,b) => b.score - a.score)) {
        if (f === hidden) continue;
        if (submitSpellOrder(game, side, key, f.id).ok) {
          if (key === 'invisibility_spell') hidden = f;
          break;
        }
      }
    }
  }

  function generateSandboxAiOrders(game, side = 'red') {
    if (game.winner || game.stage === 'finished') return;
    game.aiSides ||= {};
    if (game.aiSides[side] === game.round) return;
    game.aiSides[side] = game.round;
    const level = AI_LEVEL[game.config.aiDifficulty] ?? 1;
    const front = readFront(game, side, level);
    reinforce(game, front);
    const { view, home, goal, pressure, danger, contacts, memory } = front;
    const flags = getPlayerFlags(game, side);
    const dist = MapMod.getStaticDistance;
    const blocking = getKnownBlockingNodesForSide(game, side);
    // 只记己方曾看见的固定守军。走出视距后也不会在两条绕路之间反复折返。
    memory.guards ||= {};
    for (const n of Object.values(view.nodes)) {
      if (n.visible) {
        if (n.enemyInfo.some(e => e.side === 'neutral')) memory.guards[n.nodeId] = true;
        else delete memory.guards[n.nodeId];
      }
    }
    Object.keys(memory.guards).forEach(id => blocking.add(id));
    const pending = new Set(flags);
    const issue = (f, type, path) => {
      if (!pending.has(f)) return;
      const res = submitFlagOrder(game, side, f.id, path ? {type, path} : {type});
      if (res.ok) pending.delete(f);
    };
    const go = (f, dest, pace) => {
      if (f.nodeId === dest) return issue(f,'stay');
      const path = MapMod.findShortestPath(f.nodeId, dest, blocking) || MapMod.findShortestPath(f.nodeId, dest);
      if (!path?.length) return;
      const legal = getLegalMoveTargets(game, f);
      const stop = path.slice(0, pace || getFlagMoveRange(f)).reverse().find(id => legal[id]);
      if (stop) issue(f,'move',legal[stop]);
    };
    for (const f of flags) {
      if (!isNodeContestedOrEngaged(game, f.nodeId, side)) continue;
      const escape = chooseRetreat(game, front, f);
      issue(f, escape ? 'retreat' : 'stay', escape);
    }
    const power = f => getAliveMembers(f).reduce((n,m) => n + m.cost, 0);
    const eta = (f,id) => Math.ceil(dist(f.nodeId,id) / getFlagMoveRange(f));
    // 优先守城，按敌旗规模和预计到达时间调回足够战力；敌方龟缩本营时释放全部预备队集结攻城。
    const garrison = contacts.find(c => c.id === goal)?.count || 0;
    if (garrison === 0) memory.probedGoal = false;
    const onlyAtEnemyBase = contacts.length > 0 && contacts.every(c => c.id === goal);
    const cover = level >= 2 && !garrison && !onlyAtEnemyBase && memory.quiet <= (level === 3 ? 10 : 6) && flags.length >= 3;
    let need = danger ? Math.max(level === 3 ? 8 : 6, pressure * (level === 3 ? 6 : 4)) : cover ? (level === 3 ? 8 : 6) : 0;
    const threatPath = level === 3 && danger && contacts[0] ? (MapMod.findShortestPath(contacts[0].id, home) || []) : [];
    const defenders = flags.filter(f => f.nodeId === home || (danger && eta(f,home) <= (level === 3 ? 4 : 2)))
      .sort((a,b) => eta(a,home) - eta(b,home) || (level === 2 && !danger ?
        Math.abs(power(a) - 6) - Math.abs(power(b) - 6) : power(b) - power(a)));
    for (const f of defenders) {
      if (need <= 0) break;
      if (!pending.has(f) && f.nodeId !== home) continue;
      if (level === 3 && danger && threatPath.includes(f.nodeId) && f.nodeId !== home) {
        issue(f, 'stay');
      } else {
        go(f,home);
      }
      need -= power(f);
    }

    // 抢矿限定兵力。重复刷新不改变主攻队的目的地；大师面对龟缩高驻军时最多派 1 队顺路控矿。
    const mines = view.ordinaryMines.filter(m => m.owner !== side);
    const towers = view.watchtowers.filter(t => t.owner !== side && !memory.guards[t.nodeId]);
    const jobs = [...mines.sort((a,b) => dist(a.nodeId,home) - dist(b.nodeId,home)), ...towers];
    // 已发现的守军任务需要能扛过进场反击的队伍，避免散兵逐个送入。
    if (level >= 2 && !danger && !garrison && pending.size >= 4 && !mines.length) {
      const defended = [...view.hiddenMines, ...view.watchtowers.filter(t => memory.guards[t.nodeId])];
      const objective = defended.find(t => !view.nodes[t.nodeId].enemyInfo.some(e => e.side !== 'neutral'));
      if (objective) {
        const nearby = [...pending].filter(f => eta(f,objective.nodeId) === 1 && getPrimaryUnit(f).hp >= 30);
        if (nearby.length >= 2) nearby.slice(0,2).forEach(f => go(f,objective.nodeId));
      }
    }
    const previous = memory.jobs || {};
    memory.jobs = {};
    let scouts = Math.min(
      Math.max(1, pending.size - 1),
      level === 0 ? 1 : level === 3 && garrison >= 3 ? 1 : level >= 2 ? 3 : 2
    );
    for (const job of jobs) {
      if (scouts <= 0 || !pending.size) break;
      const id = job.nodeId;
      if (view.nodes[id].enemyInfo.length && (level >= 2 || memory.guards[id])) continue;
      const cost = f => eta(f,id) * 10 + power(f) + (dist(f.nodeId,goal) <= 2 && flags.length > 3 ? 100 : 0) -
        (previous[f.id] === job.id ? 25 : 0);
      const pick = [...pending].sort((a,b) => cost(a)-cost(b))[0];
      if (!pick || cost(pick) > 85) continue;
      memory.jobs[pick.id] = job.id;
      go(pick,id);
      scouts--;
    }

    // 集结攻城。先手进格无法攻击；面对重兵龟缩（>=5 旗），大师先派 1 支低价先锋探格并消耗敌方萨满首战标记，再攒足主力一波总攻。
    const column = [...pending];
    const near = contacts[0];
    const wave = column.filter(f => eta(f,goal) <= 1);
    const wave2 = column.filter(f => eta(f,goal) <= 2);
    let probeFlag = null;
    if (level === 3 && garrison >= 5 && wave.length >= 2 && !flags.some(f => f.nodeId === goal) && !memory.probedGoal) {
      const probePool = wave.filter(f => !['goblin_shaman', 'flagbearer'].includes(getPrimaryUnit(f).templateKey));
      probeFlag = [...(probePool.length ? probePool : wave)].sort((a, b) => power(a) - power(b))[0] || null;
      if (probeFlag) {
        memory.probedGoal = true;
        go(probeFlag, goal);
      }
    }
    const memberStrength = f => getAliveMembers(f).reduce((s, m) => s + m.hp + m.cost * 2, 0);
    const strength = wave.reduce((sum,f) => sum + memberStrength(f), 0);
    const siegeNeeded = garrison * [48, 63, 76, 74][level];
    const assaultActive = level === 3 && memory.assaultUntil >= game.round;
    if (garrison && wave.length) memory.since ??= game.round;
    else memory.since = null;
    const maxWait = level === 3
      ? (garrison >= 3 ? 24 : 8)
      : Math.min([18, 24, 33][level], garrison * 4 + 3);
    const smallGarrisonReady = garrison > 0 && garrison <= 2 && wave.length >= garrison + 1;
    const massReady = level === 3 && garrison >= 3 && wave.length >= Math.max(garrison + 4, 14);
    const wait = Boolean(probeFlag) || (
      !assaultActive && garrison && wave.length && !flags.some(f => f.nodeId === goal) &&
      !smallGarrisonReady && !massReady &&
      strength < siegeNeeded && game.round - memory.since < maxWait
    );
    if (level === 3 && !probeFlag && garrison && wave.length && !wait) {
      memory.assaultUntil = game.round + 3;
      memory.since = null;
    } else if (!probeFlag && garrison && wave.length && !wait) {
      memory.since = null;
    }
    const holds = memory.holds || {};
    memory.holds = {};
    const easyWanderNodes = ['U4', 'D4', 'U6', 'D6', 'X1', 'X2'];
    for (const f of column) {
      if (f === probeFlag) continue;
      const here = f.nodeId;
      const nearby = contacts.find(c => dist(c.id,here) <= getFlagMoveRange(f));
      if (wait && wave.includes(f)) {
        issue(f,'stay');
      } else if (level === 3 && assaultActive && wave2.includes(f)) {
        go(f, goal);
      } else if (level >= 2 && nearby && dist(here,home) < nearby.distance && nearby.distance <= 5 && !holds[f.id]) {
        memory.holds[f.id] = true;
        // 敌军入格无法出手，优先在其必经站点迎击。
        issue(f,'stay');
      } else if (level === 3 && danger && near && near.distance <= 4 && near.distance > 0 && dist(here,home) <= 4 && dist(near.id,here) > 1 && !holds[f.id]) {
        memory.holds[f.id] = true;
        const route = MapMod.findShortestPath(near.id,home);
        go(f,route[Math.min(1,route.length-1)] || home);
      } else if (level === 0) {
        // 轻松档不蹲家留守、分散巡游三路与岔道，让新手掌握先手留守与多打少节奏
        if (mines.length && game.round <= 6) {
          go(f, mines[f.orderIndex % mines.length].nodeId);
        } else if (game.round <= 8) {
          go(f, easyWanderNodes[f.orderIndex % easyWanderNodes.length]);
        } else {
          go(f, goal);
        }
      } else if (level === 1 && nearby && nearby.count <= 2 && nearby.id !== goal) {
        go(f,nearby.id);
      } else {
        go(f,goal);
      }
    }
    for (const f of pending) issue(f,'stay');
    chooseFieldSpells(game, front, flags);
  }

  function getVisibleRoundEvents(game, side) {
    if (!game || !Array.isArray(game.lastRoundEvents)) return [];
    const viewer = side === 'red' ? 'red' : 'blue';
    return game.lastRoundEvents
      .filter((e) => e.visibility === 'all' || e.visibility === viewer)
      .map((e) => ({ ...e, path: e.path ? [...e.path] : null }));
  }

  function getMatchSummary(game) {
    const unitPool = Array.isArray(game.unitRegistry) && game.unitRegistry.length > 0
      ? game.unitRegistry
      : game.flags.flatMap((f) => f.members.filter((m) => m.side === 'blue' || m.side === 'red'));
    const uniqueUnits = [];
    const seen = new Set();
    unitPool.forEach((u) => {
      if (!u || seen.has(u.id)) return;
      seen.add(u.id);
      uniqueUnits.push({
        id: u.id,
        name: u.name,
        shortName: u.shortName,
        side: u.side,
        avatar: u.avatar,
        templateKey: u.templateKey,
        alive: Boolean(u.alive),
        dmgDealt: Math.round((u.stats?.dmgDealt || 0) * 10) / 10,
        kills: Number(u.stats?.kills) || 0
      });
    });

    const sideStats = {
      blue: { dmgDealt: 0, kills: 0, survivors: 0, totalUnits: 0 },
      red: { dmgDealt: 0, kills: 0, survivors: 0, totalUnits: 0 }
    };
    uniqueUnits.forEach((u) => {
      if (u.side !== 'blue' && u.side !== 'red') return;
      sideStats[u.side].dmgDealt = Math.round((sideStats[u.side].dmgDealt + u.dmgDealt) * 10) / 10;
      sideStats[u.side].kills += u.kills;
      sideStats[u.side].totalUnits += 1;
      if (u.alive) sideStats[u.side].survivors += 1;
    });

    const sortedUnits = [...uniqueUnits].sort((a, b) => {
      const scoreA = a.dmgDealt + a.kills * 15;
      const scoreB = b.dmgDealt + b.kills * 15;
      return scoreB - scoreA;
    });
    const mvpUnit = sortedUnits.length > 0 ? sortedUnits[0] : null;

    const isFinished = game.stage === 'finished';
    const resolvedWinner = isFinished ? (game.winner || 'draw') : null;
    const status = !isFinished ? 'unfinished' : resolvedWinner === 'draw' ? 'draw' : 'finished';

    return {
      mode: 'sandbox',
      status,
      winner: resolvedWinner,
      victoryReason: isFinished ? (game.victoryReason || '') : '',
      rounds: game.round,
      seed: game.seedNum,
      seedLabel: game.seedLabel,
      difficulty: game.config.aiDifficulty || 'normal',
      gameMode: game.config.mode || 'pve',
      bases: {
        blue: { hp: game.bases.blue.hp, maxHp: game.bases.blue.maxHp },
        red: { hp: game.bases.red.hp, maxHp: game.bases.red.maxHp }
      },
      mineElixir: {
        blue: game.mineElixirEarned?.blue || 0,
        red: game.mineElixirEarned?.red || 0
      },
      firstSiegeRound: game.firstSiegeRound || { blue: null, red: null },
      capturedNodes: game.capturedNodes || { blueMines: 0, redMines: 0, blueTower: false, redTower: false },
      keyMoment: game.keyMoment || null,
      sideStats,
      mvpUnit,
      units: sortedUnits
    };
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
    getVisibleRoundEvents,
    getMatchSummary,
    getLegalMoveTargets,
    canFlagRetreat,
    submitFlagOrder,
    submitSpellOrder,
    validateCommandResourceConflict,
    isNodeInCombat,
    getFlagMoveRange,
    hasEffectiveForce,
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
