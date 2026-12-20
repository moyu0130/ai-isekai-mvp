/**
 * 《AI 异世界》棋盘沙盘模式 V1.0（整合版）— 交互界面与模式切换控制器
 */
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.SandboxMap || !window.SandboxEngine) return;

  const MapMod = window.SandboxMap;
  const Eng = window.SandboxEngine;
  const $ = (id) => document.getElementById(id);

  const SANDBOX_PRESETS = {
    balanced: {
      label: '⚖ 均衡三线军团 (39费)',
      blueUnits: ['knight', 'flagbearer', 'swordsman', 'shieldbearer', 'mage_apprentice', 'swordsman', 'shieldbearer', 'flagbearer', 'knight', 'swordsman'],
      blueSpells: ['holy_talisman'],
      redUnits: ['ogre', 'jungle_boar', 'goblin_shaman', 'goblin', 'wolf', 'goblin', 'goblin_shaman', 'wolf', 'ogre', 'goblin'],
      redSpells: ['invisibility_spell']
    },
    rush: {
      label: '🐎 快攻夺矿阵 (40费)',
      blueUnits: ['knight', 'knight', 'knight', 'flagbearer', 'swordsman', 'swordsman', 'shieldbearer', 'goblin', 'goblin', 'goblin', 'goblin'],
      blueSpells: ['holy_talisman'],
      redUnits: ['wolf', 'goblin', 'wolf', 'goblin', 'goblin', 'goblin', 'jungle_boar', 'goblin_shaman', 'goblin_shaman', 'ogre'],
      redSpells: ['invisibility_spell', 'holy_talisman']
    }
  };

  const ui = {
    activeMode: 'sandbox', // 'sandbox' | 'arena'
    game: null,
    viewerSide: 'blue', // PvE 始终 'blue'；PvP 随 planning_blue / planning_red 切换
    selectedFlagId: null,
    selectedNodeId: 'M5',
    hoverNodeId: null,
    orderMode: 'move', // 'move' | 'retreat'
    pendingSpellKey: null,
    mountPickMode: null, // mountFlagId
    showConfig: false,
    shopExpanded: false,
    idleRounds: 0,
    userInteracted: false,
    activeCampaign: null,
    recordedFinish: false,
    replaySpeed: 1, // 1 = 550ms, 2 = 260ms, 0 = instant
    replay: {
      events: [],
      index: -1,
      playing: false,
      timerId: null
    },
    configDraft: { ...Eng.DEFAULT_SANDBOX_CONFIG }
  };

  function getAssets() {
    return window.GameAssets || null;
  }

  function getAudio() {
    return window.DemoAudio || null;
  }

  function unitPortraitHtml(key, fallback, size = 'xs', faction = '') {
    const assets = getAssets();
    if (assets && typeof assets.renderPortraitHtml === 'function') {
      return assets.renderPortraitHtml(key, { size, fallback, faction });
    }
    return fallback || '⚔';
  }

  function clearReplayTimer() {
    if (ui.replay.timerId !== null) {
      clearTimeout(ui.replay.timerId);
      ui.replay.timerId = null;
    }
    ui.replay.playing = false;
  }

  function resetReplayState() {
    clearReplayTimer();
    ui.replay.events = [];
    ui.replay.index = -1;
  }

  function advanceReplayStep() {
    clearReplayTimer();
    if (!ui.replay.events.length) return;
    if (ui.replay.index < ui.replay.events.length - 1) {
      ui.replay.index += 1;
    }
    renderSandbox();
  }

  function skipReplayToEnd() {
    clearReplayTimer();
    if (ui.replay.events.length > 0) {
      ui.replay.index = ui.replay.events.length - 1;
    }
    renderSandbox();
  }

  function scheduleNextReplayTick() {
    clearReplayTimer();
    if (!ui.replay.events.length) return;
    if (ui.replaySpeed === 0) {
      ui.replay.index = ui.replay.events.length - 1;
      return;
    }
    if (ui.replay.index >= ui.replay.events.length - 1) return;
    const delay = ui.replaySpeed === 2 ? 260 : 550;
    ui.replay.playing = true;
    ui.replay.timerId = setTimeout(() => {
      ui.replay.timerId = null;
      ui.replay.index += 1;
      if (ui.replay.index < ui.replay.events.length - 1) {
        renderSandbox();
        scheduleNextReplayTick();
      } else {
        ui.replay.playing = false;
        renderSandbox();
      }
    }, delay);
  }

  function startReplayPlayback(events) {
    resetReplayState();
    ui.replay.events = Array.isArray(events) ? events : [];
    if (ui.replay.events.length === 0) return;
    if (ui.replaySpeed === 0) {
      ui.replay.index = ui.replay.events.length - 1;
    } else {
      ui.replay.index = 0;
      if (ui.replay.events.length > 1) {
        scheduleNextReplayTick();
      }
    }
  }

  function getViewerSide() {
    if (!ui.game) return 'blue';
    if (ui.game.config.mode === 'pvp' && ui.game.stage === 'planning_red') return 'red';
    return 'blue';
  }

  function initNewSandboxGame(customCfg = null) {
    resetReplayState();
    ui.activeCampaign = null;
    ui.recordedFinish = false;
    ui.idleRounds = 0;
    ui.shopExpanded = false;
    const cfg = customCfg ? { ...ui.configDraft, ...customCfg } : { ...ui.configDraft };
    if (customCfg && customCfg.aiDifficulty) ui.configDraft.aiDifficulty = customCfg.aiDifficulty;
    if (customCfg && customCfg.mode) ui.configDraft.mode = customCfg.mode;
    ui.game = Eng.createSandboxGame(cfg);
    ui.selectedFlagId = null;
    ui.selectedNodeId = 'M5';
    ui.pendingSpellKey = null;
    ui.mountPickMode = null;
    ui.viewerSide = 'blue';

    // 默认配好两套可立即开战的三线精锐部队（玩家也可清零重买，或直接加买增援）
    deployBalancedBundle('blue');
    deployBalancedBundle('red');
    Eng.startNextRound(ui.game);

    const firstFlags = Eng.getPlayerFlags(ui.game, 'blue');
    if (firstFlags.length > 0) ui.selectedFlagId = firstFlags[0].id;
    renderSandbox();
  }

  function startCampaignLevel(levelCfg) {
    if (!levelCfg || !window.DemoCampaign) return false;
    resetReplayState();
    ui.activeMode = 'sandbox';
    ui.userInteracted = true;
    ui.activeCampaign = levelCfg;
    ui.recordedFinish = false;
    ui.idleRounds = 0;
    ui.shopExpanded = false;
    ui.viewerSide = 'blue';
    ui.pendingSpellKey = null;
    ui.mountPickMode = null;
    ui.orderMode = 'move';
    ui.showConfig = false;

    $('btnSwitchSandbox')?.classList.add('active');
    $('btnSwitchArena')?.classList.remove('active');
    $('sandboxApp')?.classList.remove('hidden');
    $('mainLayout')?.classList.add('hidden');
    $('timelineBar')?.classList.add('hidden');
    $('phaseTracker')?.classList.add('hidden');

    const res = window.DemoCampaign.setupSandboxCampaignGame(Eng, levelCfg);
    res.game.campaign = { ...levelCfg, runtimeHint: res.runtimeHint || levelCfg.hint };
    res.game.recordedFinish = false;
    ui.activeCampaign = res.game.campaign;
    ui.game = res.game;
    ui.selectedFlagId = res.primaryFlagId;
    ui.selectedNodeId = res.focusNodeId || 'M5';
    renderSandbox();
    return true;
  }

  function deployBalancedBundle(side) {
    const g = ui.game;
    const budget = g.elixir[side];
    if (side === 'blue') {
      const picks = budget >= 50
        ? ['knight', 'knight', 'flagbearer', 'mage_apprentice', 'swordsman', 'shieldbearer', 'jungle_boar', 'goblin_shaman', 'goblin', 'shieldbearer', 'swordsman']
        : ['knight', 'flagbearer', 'mage_apprentice', 'swordsman', 'shieldbearer', 'knight', 'swordsman', 'shieldbearer', 'flagbearer'];
      const spells = ['holy_talisman', 'invisibility_spell'];
      picks.forEach((k) => { if (g.elixir[side] >= Eng.UNIT_TEMPLATES[k].cost) Eng.buyUnit(g, side, k); });
      spells.forEach((sk) => { if (g.elixir[side] >= Eng.SPELLS[sk].cost) Eng.buySpell(g, side, sk); });
    } else {
      const picks = budget >= 50
        ? ['ogre', 'jungle_boar', 'goblin_shaman', 'goblin', 'wolf', 'goblin_shaman', 'goblin', 'ogre', 'knight', 'swordsman']
        : ['ogre', 'jungle_boar', 'goblin_shaman', 'goblin', 'wolf', 'goblin', 'goblin_shaman', 'ogre', 'goblin'];
      const spells = ['invisibility_spell', 'holy_talisman'];
      picks.forEach((k) => { if (g.elixir[side] >= Eng.UNIT_TEMPLATES[k].cost) Eng.buyUnit(g, side, k); });
      spells.forEach((sk) => { if (g.elixir[side] >= Eng.SPELLS[sk].cost) Eng.buySpell(g, side, sk); });
      // 自动为红方坐骑合体
      const mounts = Eng.getPlayerFlags(g, side).filter((f) => f.members[0].templateKey === 'wolf' || f.members[0].templateKey === 'jungle_boar');
      mounts.forEach((mf) => {
        const cap = mf.members[0].templateKey === 'wolf' ? 1 : 2;
        const cands = Eng.getPlayerFlags(g, side).filter((cf) => cf.id !== mf.id && cf.nodeId === mf.nodeId && cf.members.length === 1);
        cands.forEach((cf) => {
          if (mf.members.length - 1 < cap) Eng.mountRiderOnFlag(g, side, mf.id, cf.id);
        });
      });
    }
  }

  function switchTopMode(targetMode) {
    ui.activeMode = targetMode;
    const isSandbox = targetMode === 'sandbox';
    $('btnSwitchSandbox')?.classList.toggle('active', isSandbox);
    $('btnSwitchArena')?.classList.toggle('active', !isSandbox);

    $('sandboxApp')?.classList.toggle('hidden', !isSandbox);
    $('mainLayout')?.classList.toggle('hidden', isSandbox);
    $('timelineBar')?.classList.toggle('hidden', isSandbox || !$('battleStage') || $('battleStage').classList.contains('hidden'));
    $('phaseTracker')?.classList.toggle('hidden', isSandbox);

    if (isSandbox) {
      if (!ui.game) initNewSandboxGame();
      else renderSandbox();
    }
    window.TutorialGuide?.onUiUpdated?.(ui.activeMode);
  }

  function startTutorialScenario() {
    if (ui.activeCampaign && ui.game && ui.game.stage !== 'finished' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const ok = window.confirm('进入独立的「3 旗精简教学局」将离开当前战役且不会推进通关进度，确定继续吗？');
      if (!ok) return false;
    }
    ui.activeMode = 'sandbox';
    ui.userInteracted = true;
    $('btnSwitchSandbox')?.classList.add('active');
    $('btnSwitchArena')?.classList.remove('active');
    $('sandboxApp')?.classList.remove('hidden');
    $('mainLayout')?.classList.add('hidden');
    $('timelineBar')?.classList.add('hidden');
    $('phaseTracker')?.classList.add('hidden');

    const g = Eng.createSandboxGame({
      mode: 'pve',
      aiDifficulty: 'easy',
      startingElixir: 20,
      BASE_HP: 60,
      BASE_DEF: 0,
      hiddenMineCount: 0,
      seed: 2026
    });
    resetReplayState();
    ui.activeCampaign = null;
    ui.recordedFinish = false;
    ui.game = g;
    ui.viewerSide = 'blue';
    ui.pendingSpellKey = null;
    ui.mountPickMode = null;
    ui.orderMode = 'move';
    ui.showConfig = false;

    const bKnight = Eng.buyUnit(g, 'blue', 'knight', 'M2').flag;
    Eng.buyUnit(g, 'blue', 'swordsman', 'H');
    Eng.buyUnit(g, 'blue', 'shieldbearer', 'H');
    Eng.buySpell(g, 'blue', 'holy_talisman');

    Eng.buyUnit(g, 'red', 'goblin', 'M7');
    Eng.buyUnit(g, 'red', 'swordsman', 'M8');
    Eng.buyUnit(g, 'red', 'shieldbearer', 'G');

    Eng.spawnOrdinaryMine(g, 'M5');
    Eng.startNextRound(g, { skipAutoSpawn: true });
    Eng.addSandboxLog(g, '🎓 双方各以 3 旗开局，每回合均可增援。骑士可先走到 M4，再争夺 M5 矿场。移动后本回合不能攻击。', 'blue', 'M2', 'round');

    ui.selectedFlagId = bKnight?.id || null;
    ui.selectedNodeId = 'M5';
    renderSandbox();
  }

  function getReachableForSelected() {
    const g = ui.game;
    const side = getViewerSide();
    if (!g || !ui.selectedFlagId) return {};
    const flag = Eng.getFlagById(g, ui.selectedFlagId);
    if (!flag || flag.side !== side || !flag.members.some((m) => m.alive)) return {};
    return Eng.getLegalMoveTargets(g, flag);
  }

  function buildSvgMapHtml(view) {
    const g = ui.game;
    const side = getViewerSide();
    const reachable = getReachableForSelected();
    const selFlag = ui.selectedFlagId ? Eng.getFlagById(g, ui.selectedFlagId) : null;

    // 路径高亮边集合
    const previewEdges = new Set();
    let previewPath = null;
    if (selFlag && ui.hoverNodeId && reachable[ui.hoverNodeId]) {
      previewPath = [selFlag.nodeId, ...reachable[ui.hoverNodeId]];
    } else if (selFlag && g.orders[side].flags[selFlag.id]?.path?.length > 0) {
      previewPath = [selFlag.nodeId, ...g.orders[side].flags[selFlag.id].path];
    }
    if (previewPath) {
      for (let i = 0; i < previewPath.length - 1; i++) {
        previewEdges.add(`${previewPath[i]}-${previewPath[i + 1]}`);
        previewEdges.add(`${previewPath[i + 1]}-${previewPath[i]}`);
      }
    }

    const edgesSvg = MapMod.EDGES.map(([a, b]) => {
      const na = MapMod.NODES[a];
      const nb = MapMod.NODES[b];
      const isCross = !na.isMainLane || !nb.isMainLane ? (na.lane !== nb.lane || na.lane === 'cross') : na.lane !== nb.lane;
      const isPreview = previewEdges.has(`${a}-${b}`);
      const casing = `<line class="sb-edge-casing ${isCross ? 'cross' : ''}" x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}" />`;
      const cls = `sb-edge ${isCross ? 'cross' : ''} ${isPreview ? 'path-preview' : ''}`;
      return `${casing}<line class="${cls}" x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}" />`;
    }).join('');

    const assets = getAssets();
    const isNight = view.dayNight?.phase === 'night';
    const mapUrl = assets?.getBoardMapUrl ? assets.getBoardMapUrl(isNight) : '';
    const clipDefs = [];

    function octagonPoints(cx, cy, radius) {
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI / 4) * i + Math.PI / 8;
        pts.push(`${(cx + radius * Math.cos(ang)).toFixed(1)},${(cy + radius * Math.sin(ang)).toFixed(1)}`);
      }
      return pts.join(' ');
    }

    function diamondPoints(cx, cy, radius) {
      return `${cx},${cy - radius} ${cx + radius},${cy} ${cx},${cy + radius} ${cx - radius},${cy}`;
    }

    const nodesSvg = MapMod.NODE_IDS.map((nid) => {
      const n = MapMod.NODES[nid];
      const nv = view.nodes[nid];
      const mine = view.ordinaryMines.find((m) => m.nodeId === nid);
      const hmine = view.hiddenMines.find((hm) => hm.nodeId === nid);
      const tower = view.watchtowers.find((t) => t.nodeId === nid);

      const classes = ['sb-node-group'];
      classes.push(nv.visible ? 'visible' : 'fogged');
      if (nv.towerScouted) classes.push('tower-scouted');
      if (reachable[nid]) classes.push('reachable');
      if (ui.selectedNodeId === nid) classes.push('selected');
      if (nv.combatRevealed) classes.push('combat');
      if (nid === 'H') classes.push('base-blue');
      if (nid === 'G') classes.push('base-red');

      const isCrossNode = n.lane === 'cross';
      const isCompactY = /^Y[1-4]$/.test(nid);
      const isCenterM5 = nid === 'M5';
      const r = n.isBase ? 28 : isCompactY ? 15 : isCenterM5 ? 23 : isCrossNode ? 17 : 19;

      // 差异化建筑节点底形：八边形要塞（基地）、双环罗盘星台（M5）、菱形符文碑（岔路）、立体石盘（主路）
      let shapeSvg = '';
      if (n.isBase) {
        const baseObj = nid === 'H' ? g.bases.blue : g.bases.red;
        const hpRatio = baseObj && baseObj.maxHp ? Math.max(0, Math.min(1, (baseObj.hp ?? baseObj.maxHp) / baseObj.maxHp)) : 1;
        const ringR = r + 5;
        const circ = 2 * Math.PI * ringR;
        const dashOffset = (circ * (1 - hpRatio)).toFixed(1);
        const arcColor = nid === 'H' ? '#38bdf8' : '#f87171';
        shapeSvg = `
          <polygon class="sb-node-circle" points="${octagonPoints(n.x, n.y, r)}" />
          <polygon points="${octagonPoints(n.x, n.y, r - 6)}" fill="none" stroke="rgba(247,215,128,0.4)" stroke-width="1.2" />
          <circle cx="${n.x}" cy="${n.y}" r="${ringR}" fill="none" stroke="rgba(15,23,42,0.75)" stroke-width="3.5" />
          <circle cx="${n.x}" cy="${n.y}" r="${ringR}" fill="none" stroke="${arcColor}" stroke-width="3.5" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 ${n.x} ${n.y})" stroke-linecap="round" />
        `;
      } else if (isCenterM5) {
        shapeSvg = `
          <circle cx="${n.x}" cy="${n.y}" r="${r + 5}" fill="none" stroke="rgba(247,215,128,0.45)" stroke-width="1.5" stroke-dasharray="4 4" />
          <circle class="sb-node-circle" cx="${n.x}" cy="${n.y}" r="${r}" />
          <path d="M ${n.x} ${n.y - r + 4} L ${n.x + 4} ${n.y - 4} L ${n.x + r - 4} ${n.y} L ${n.x + 4} ${n.y + 4} L ${n.x} ${n.y + r - 4} L ${n.x - 4} ${n.y + 4} L ${n.x - r + 4} ${n.y} L ${n.x - 4} ${n.y - 4} Z" fill="rgba(247,215,128,0.14)" stroke="rgba(247,215,128,0.35)" stroke-width="0.9" pointer-events="none" />
        `;
      } else if (isCrossNode) {
        shapeSvg = `
          <polygon class="sb-node-circle" points="${diamondPoints(n.x, n.y, r + 2)}" />
          <polygon points="${diamondPoints(n.x, n.y, r - 4)}" fill="none" stroke="rgba(247,215,128,0.22)" stroke-width="1" pointer-events="none" />
        `;
      } else {
        shapeSvg = `
          <circle class="sb-node-circle" cx="${n.x}" cy="${n.y}" r="${r}" />
          <circle cx="${n.x}" cy="${n.y}" r="${r - 4}" fill="none" stroke="rgba(247,215,128,0.18)" stroke-width="1" pointer-events="none" />
        `;
      }

      const scoutRingSvg = nv.towerScouted
        ? `<circle class="sb-scout-ring" cx="${n.x}" cy="${n.y}" r="${r + 7}" />`
        : '';

      // 精致 SVG 胶囊徽章（Y1..Y4 移到节点左侧避免与垂直标签碰撞）
      let questTag = '';
      const qx = isCompactY ? n.x - r - 30 : n.x;
      const qy = isCompactY ? n.y - 8 : n.y - r - 21;
      if (mine) {
        const ownerColor = mine.contested ? '#fb923c' : mine.owner === 'blue' ? '#38bdf8' : mine.owner === 'red' ? '#f87171' : '#fde047';
        const ownerDot = mine.contested ? '⚔' : mine.owner === 'blue' ? '蓝' : mine.owner === 'red' ? '红' : '空';
        questTag = `
          <g pointer-events="none">
            <rect x="${qx - 24}" y="${qy}" width="48" height="16" rx="8" fill="rgba(11,18,34,0.92)" stroke="${ownerColor}" stroke-width="1.2" />
            <text x="${qx}" y="${qy + 11.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fef08a">⛏${ownerDot}·${mine.remainingPayouts}</text>
          </g>
        `;
      } else if (hmine) {
        questTag = `
          <g pointer-events="none">
            <rect x="${qx - 28}" y="${qy}" width="56" height="16" rx="8" fill="rgba(30,18,48,0.92)" stroke="#c084fc" stroke-width="1.2" />
            <text x="${qx}" y="${qy + 11.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#e9d5ff">🗝废矿8水</text>
          </g>
        `;
      } else if (tower) {
        const tColor = tower.owner === 'blue' ? '#38bdf8' : tower.owner === 'red' ? '#f87171' : '#7dd3fc';
        const tTxt = tower.owner === 'blue' ? '塔·蓝' : tower.owner === 'red' ? '塔·红' : '哨塔';
        questTag = `
          <g pointer-events="none">
            <rect x="${qx - 23}" y="${qy}" width="46" height="16" rx="8" fill="rgba(11,22,40,0.92)" stroke="${tColor}" stroke-width="1.2" />
            <text x="${qx}" y="${qy + 11.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#bae6fd">🗼${tTxt}</text>
          </g>
        `;
      }

      // 棋盘小旗显示（优先使用路线 A 圆形立绘徽章，严格遵守战争迷雾）
      const tokens = [];
      if (nv.myFlags.length > 0) {
        const host = Eng.getPrimaryUnit(nv.myFlags[0]);
        if (assets && host && assets.PORTRAITS[host.templateKey]) {
          const cid = `sbClip_${nid}_my`;
          const tr = nv.enemyInfo.length > 0 ? 11 : 13;
          const ty = nv.enemyInfo.length > 0 ? n.y - 3 : n.y;
          const tx = nv.enemyInfo.length > 0 ? n.x - 8 : n.x;
          clipDefs.push(`<clipPath id="${cid}"><circle cx="${tx}" cy="${ty}" r="${tr}" /></clipPath>`);
          const ring = nv.myFlags[0].stealthed ? '#93c5fd' : (side === 'blue' ? '#60a5fa' : '#f87171');
          tokens.push(assets.renderSvgTokenPortrait(host.templateKey, tx, ty, tr, ring, cid));
          if (nv.myFlags.length > 1) {
            tokens.push(`<circle cx="${tx + tr}" cy="${ty + tr - 2}" r="7" fill="#0f172a" stroke="#f7d780" stroke-width="1"/><text x="${tx + tr}" y="${ty + tr + 2}" text-anchor="middle" font-size="9" font-weight="700" fill="#f7d780">×${nv.myFlags.length}</text>`);
          }
        } else {
          const myIcons = nv.myFlags.map((f) => Eng.getPrimaryUnit(f).avatar + (f.stealthed ? '🌫' : '')).join('');
          tokens.push(`<text x="${n.x}" y="${n.y + 4}" text-anchor="middle" font-size="12" fill="#e0f2fe">${side === 'blue' ? '🔵' : '🔴'}${nv.myFlags.length > 1 ? `×${nv.myFlags.length}` : ''} ${myIcons}</text>`);
        }
      }
      if (nv.enemyInfo.length > 0) {
        const firstDet = nv.enemyInfo.find((ei) => ei.detailed && ei.members && ei.members[0]);
        if (assets && firstDet && assets.PORTRAITS[firstDet.members[0].templateKey]) {
          const p = firstDet.members[0];
          const cid = `sbClip_${nid}_en`;
          const tr = nv.myFlags.length > 0 ? 11 : 13;
          const tx = nv.myFlags.length > 0 ? n.x + 8 : n.x;
          const ty = nv.myFlags.length > 0 ? n.y + 5 : n.y;
          clipDefs.push(`<clipPath id="${cid}"><circle cx="${tx}" cy="${ty}" r="${tr}" /></clipPath>`);
          const ring = firstDet.side === 'neutral' ? '#d97706' : (firstDet.side === 'red' ? '#f87171' : '#60a5fa');
          tokens.push(assets.renderSvgTokenPortrait(p.templateKey, tx, ty, tr, ring, cid));
          const totalEnFlags = nv.enemyInfo.reduce((sum, ei) => sum + (ei.flagCount || 1), 0);
          if (totalEnFlags > 1) {
            tokens.push(`<circle cx="${tx + tr}" cy="${ty + tr - 2}" r="7" fill="#0f172a" stroke="#f87171" stroke-width="1"/><text x="${tx + tr}" y="${ty + tr + 2}" text-anchor="middle" font-size="9" font-weight="700" fill="#fecaca">×${totalEnFlags}</text>`);
          }
        } else {
          const enemyStr = nv.enemyInfo.map((ei) => {
            const dot = ei.side === 'blue' ? '🔵' : ei.side === 'red' ? '🔴' : '🟤';
            if (ei.detailed) {
              const p = ei.members[0];
              return `${dot}${p.avatar}`;
            }
            return `${dot}×${ei.flagCount}`;
          }).join(' ');
          const yOff = nv.myFlags.length > 0 ? 17 : 5;
          tokens.push(`<text x="${n.x}" y="${n.y + yOff}" text-anchor="middle" font-size="11" fill="#fecaca">${enemyStr}</text>`);
        }
      }

      const stepBadge = reachable[nid]
        ? `<circle cx="${n.x + r - 3}" cy="${n.y - r + 3}" r="8" fill="#10b981"/><text x="${n.x + r - 3}" y="${n.y - r + 7}" text-anchor="middle" font-size="10" font-weight="700" fill="#052e16">${reachable[nid].length}</text>`
        : '';

      const labelSvg = isCompactY
        ? `<text class="sb-node-label side-right" x="${n.x + r + 5}" y="${n.y + 4}">${n.id}</text>`
        : `<text class="sb-node-label" x="${n.x}" y="${n.y + r + 14}">${n.isBase ? n.label : n.id}</text>`;

      return `
        <g class="${classes.join(' ')}" data-node="${nid}">
          ${scoutRingSvg}
          ${shapeSvg}
          ${questTag}
          ${tokens.join('')}
          ${stepBadge}
          ${labelSvg}
        </g>
      `;
    }).join('');

    const curEv = (ui.replay.events.length > 0 && ui.replay.index >= 0)
      ? ui.replay.events[Math.min(ui.replay.index, ui.replay.events.length - 1)]
      : null;
    let replayOverlaySvg = '';
    if (curEv) {
      if (Array.isArray(curEv.path) && curEv.path.length > 1) {
        const pts = curEv.path.map((pid) => MapMod.NODES[pid]).filter(Boolean);
        if (pts.length > 1) {
          const dAttr = pts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
          replayOverlaySvg += `<path class="sb-replay-trail" d="${dAttr}" />`;
        }
      }
      const pulseNodeId = curEv.toNodeId || curEv.nodeId;
      const pulseNode = pulseNodeId ? MapMod.NODES[pulseNodeId] : null;
      if (pulseNode) {
        const pCls = curEv.phase === 'combat' ? 'combat' : curEv.phase === 'mine' ? 'mine' : '';
        replayOverlaySvg += `<circle class="sb-replay-pulse ${pCls}" cx="${pulseNode.x}" cy="${pulseNode.y}" r="24" />`;
      }
    }

    const boardBgSvg = mapUrl
      ? `<image href="${mapUrl}" x="0" y="0" width="1120" height="460" preserveAspectRatio="xMidYMid slice" opacity="${isNight ? '0.62' : '0.58'}" />`
      : '';
    const vignetteSvg = isNight
      ? '<rect x="0" y="0" width="1120" height="460" fill="url(#sbNightScrim)" />'
      : '<rect x="0" y="0" width="1120" height="460" fill="url(#sbDayScrim)" />';
    const ornamentsSvg = `
      <g pointer-events="none" opacity="0.72">
        <rect x="6" y="6" width="1108" height="448" rx="10" fill="none" stroke="rgba(226,184,87,0.34)" stroke-width="1.2" />
        <path d="M 10 34 L 10 10 L 34 10 M 1086 10 L 1110 10 L 1110 34 M 10 426 L 10 450 L 34 450 M 1086 450 L 1110 450 L 1110 426" fill="none" stroke="#e2b857" stroke-width="2.4" stroke-linecap="square" />
        <text class="sb-lane-plaque" x="260" y="28">北岭高地 · 上路</text>
        <text class="sb-lane-plaque" x="260" y="200">王室大道 · 中路</text>
        <text class="sb-lane-plaque" x="260" y="438">幽谷密林 · 下路</text>
        <g transform="translate(1062,402)" opacity="0.42">
          <circle cx="0" cy="0" r="26" fill="none" stroke="#e2b857" stroke-width="1.2" />
          <circle cx="0" cy="0" r="20" fill="none" stroke="#e2b857" stroke-width="0.7" stroke-dasharray="3 3" />
          <path d="M 0 -24 L 5 -5 L 24 0 L 5 5 L 0 24 L -5 5 L -24 0 L -5 -5 Z" fill="rgba(226,184,87,0.28)" stroke="#f7d780" stroke-width="1" />
          <text x="0" y="-28" text-anchor="middle" font-size="8.5" fill="#f7d780" font-weight="700">N</text>
        </g>
      </g>
    `;

    return `
      <svg class="sandbox-svg" viewBox="0 0 1120 460" aria-label="三线棋盘沙盘地图">
        <defs>
          <radialGradient id="sbDayScrim" cx="50%" cy="50%" r="68%">
            <stop offset="0%" stop-color="#0f172a" stop-opacity="0.18"/>
            <stop offset="68%" stop-color="#0a1020" stop-opacity="0.46"/>
            <stop offset="100%" stop-color="#060914" stop-opacity="0.76"/>
          </radialGradient>
          <radialGradient id="sbNightScrim" cx="50%" cy="50%" r="68%">
            <stop offset="0%" stop-color="#1e1b4b" stop-opacity="0.22"/>
            <stop offset="68%" stop-color="#090c1c" stop-opacity="0.56"/>
            <stop offset="100%" stop-color="#050712" stop-opacity="0.82"/>
          </radialGradient>
          ${clipDefs.join('')}
        </defs>
        ${boardBgSvg}
        ${vignetteSvg}
        ${ornamentsSvg}
        ${edgesSvg}
        ${replayOverlaySvg}
        ${nodesSvg}
      </svg>
    `;
  }

  function renderSandbox() {
    const root = $('sandboxApp');
    const g = ui.game;
    if (!root || !g) return;

    const side = getViewerSide();
    const view = Eng.getPublicViewForSide(g, side);
    const dn = view.dayNight;
    const isNight = dn.phase === 'night';
    const myFlags = Eng.getPlayerFlags(g, side);
    const selFlag = ui.selectedFlagId ? Eng.getFlagById(g, ui.selectedFlagId) : null;
    const selNodeView = view.nodes[ui.selectedNodeId] || view.nodes.M5;

    const blueFlagsCnt = Eng.getPlayerFlags(g, 'blue').length;
    const redFlagsCnt = Eng.getPlayerFlags(g, 'red').length;

    // 顶部沙盘 HUD
    const hudHtml = `
      <div class="sandbox-hud ${isNight ? 'night-mode' : ''}">
        <div class="sandbox-hud-group">
          <span class="sb-pill ${isNight ? 'night' : 'day'}">${dn.icon} 第 <strong>${g.round}</strong> 回合 · ${dn.label}（互见${dn.unitVision}步 / 塔矿${dn.towerVision}步）</span>
          <span class="sb-pill blue">🏰 人类基地 H：<strong>${g.bases.blue.hp === null ? '无敌' : `${g.bases.blue.hp}/${g.bases.blue.maxHp}`}</strong> · 💧 ${g.elixir.blue} 圣水 · 🚩 ${blueFlagsCnt} 旗</span>
          <span class="sb-pill red">🏰 哥布林基地 G：<strong>${g.bases.red.hp === null ? '无敌' : `${g.bases.red.hp}/${g.bases.red.maxHp}`}</strong> · 💧 ${g.config.mode === 'pvp' && side === 'blue' ? '保密' : g.elixir.red} 圣水 · 🚩 ${redFlagsCnt} 旗</span>
          <span class="sb-pill">⚡ 固定同速先手：<strong>${g.config.FIRST_PLAYER === 'blue' ? '蓝方' : '红方'}</strong></span>
        </div>
        <div class="sandbox-hud-group">
          <select id="sbModeSel" class="speed-select" aria-label="沙盘模式">
            <option value="pve" ${g.config.mode === 'pve' ? 'selected' : ''}>🤖 人机对战</option>
            <option value="pvp" ${g.config.mode === 'pvp' ? 'selected' : ''}>🎭 双人热座</option>
          </select>
          <select id="sbDiffSel" class="speed-select ${g.config.mode === 'pvp' ? 'hidden' : ''}" aria-label="沙盘 AI 难度">
            <option value="easy" ${g.config.aiDifficulty === 'easy' ? 'selected' : ''}>🌱 轻松 · 就近抢矿</option>
            <option value="normal" ${g.config.aiDifficulty === 'normal' ? 'selected' : ''}>⚔️ 标准 · 分兵支援</option>
            <option value="hard" ${g.config.aiDifficulty === 'hard' ? 'selected' : ''}>🔥 困难 · 预留驻军</option>
            <option value="master" ${g.config.aiDifficulty === 'master' ? 'selected' : ''}>👑 大师 · 预判拦截</option>
          </select>
          <button type="button" class="btn btn-ghost btn-sm" id="sbBtnConfig">⚙ 沙盘参数</button>
          <button type="button" class="btn btn-outline btn-sm" id="sbBtnRestart">↺ 新开一局</button>
        </div>
      </div>
    `;

    // 可选配置面板
    const configDrawerHtml = ui.showConfig ? `
      <div class="sb-card">
        <div class="sb-section-head">
          <h3>⚙ 棋盘沙盘规则配置（修改后点击「应用并新开一局」生效）</h3>
          <button type="button" class="btn btn-ghost btn-xs" id="sbCloseConfig">收起</button>
        </div>
        <div class="sb-config-grid">
          <label class="sb-config-field">开局圣水 (40 / 50)
            <select id="cfgElixir">
              <option value="40" ${ui.configDraft.startingElixir === 40 ? 'selected' : ''}>40 点圣水（标准）</option>
              <option value="50" ${ui.configDraft.startingElixir === 50 ? 'selected' : ''}>50 点圣水（大军）</option>
            </select>
          </label>
          <label class="sb-config-field">固定同速先手 (FIRST_PLAYER)
            <select id="cfgFirstPlayer">
              <option value="blue" ${ui.configDraft.FIRST_PLAYER === 'blue' ? 'selected' : ''}>始终蓝方先手</option>
              <option value="red" ${ui.configDraft.FIRST_PLAYER === 'red' ? 'selected' : ''}>始终红方先手</option>
            </select>
          </label>
          <label class="sb-config-field">单格同方容量（V1.0 整合版）
            <input type="text" value="无上限（含所有格）" disabled />
          </label>
          <label class="sb-config-field">大本营生命 BASE_HP（防御 0）
            <select id="cfgBaseHp">
              <option value="150" ${ui.configDraft.BASE_HP === 150 ? 'selected' : ''}>150 生命（默认）</option>
              <option value="60" ${ui.configDraft.BASE_HP === 60 ? 'selected' : ''}>60 生命（快速攻城）</option>
              <option value="null" ${ui.configDraft.BASE_HP === null ? 'selected' : ''}>不可摧毁（仅全灭胜）</option>
            </select>
          </label>
        </div>
        <div>
          <button type="button" class="btn btn-primary btn-sm" id="sbApplyConfig">✓ 应用配置并新开沙盘</button>
        </div>
      </div>
    ` : '';

    // 当前操作方的全部存活小旗卡片
    const flagCardsHtml = myFlags.map((f) => {
      const host = Eng.getPrimaryUnit(f);
      const ord = g.orders[side].flags[f.id] || { type: 'stay' };
      const spd = Eng.getFlagEffectiveSpd(g, f);
      const range = Eng.getFlagMoveRange ? Eng.getFlagMoveRange(f) : MapMod.getMoveRange(spd);
      const engaged = g.flags.some((of) => of.nodeId === f.nodeId && of.members.some((m) => m.alive) && of.side !== side);
      const retreatCheck = Eng.canFlagRetreat(g, f);
      const membersStr = f.members.map((m) => `${m.avatar}${m.shortName}(${m.hp}/${m.maxHp})`).join(' + ');
      const ordText = ord.type === 'move' ? `🏃 行军 → ${ord.path.join('→')}` : ord.type === 'retreat' ? `💨 脱战 → ${ord.path.join('→')}` : '🛡️ 原地留守';
      const canMount = (host.templateKey === 'wolf' && f.members.length < 2) || (host.templateKey === 'jungle_boar' && f.members.length < 3);

      return `
        <div class="sb-flag-card ${ui.selectedFlagId === f.id ? 'selected' : ''}" data-flag-id="${f.id}">
          <div class="sb-flag-top">
            <span class="sb-flag-title-wrap">${unitPortraitHtml(host.templateKey, host.avatar, 'sm', side === 'red' ? 'goblin' : 'human')} <span>${host.name} @ <strong>${f.nodeId}</strong></span></span>
            <span>💨速${spd}(走${range}格)</span>
          </div>
          <div class="sb-flag-meta">${membersStr}${f.stealthed ? ' · 🌫️隐形' : ''}${f.holyProtectedThisRound ? ' · 🧿护符' : ''}</div>
          <div class="sb-flag-meta" style="color:#fde68a">${ordText}</div>
          <div class="sb-flag-actions">
            <button type="button" class="btn btn-ghost btn-xs sb-btn-stay" data-fid="${f.id}">留守</button>
            ${engaged ? `<button type="button" class="btn btn-ghost btn-xs sb-btn-retreat" data-fid="${f.id}" ${retreatCheck.ok ? '' : `disabled title="${retreatCheck.reason}"`}>💨 脱战</button>` : ''}
            ${canMount && !engaged ? `<button type="button" class="btn btn-ghost btn-xs sb-btn-mount" data-fid="${f.id}">🐺 挂载同格队友</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    // 场外法术快捷释放条
    const mySpells = g.spells[side];
    const spellBtnsHtml = mySpells.owned.map((sk) => {
      const sp = Eng.SPELLS[sk];
      const used = Boolean(mySpells.used[sk]);
      const planned = g.orders[side].spells[sk];
      const isPending = ui.pendingSpellKey === sk;
      return `
        <button type="button" class="spell-dock-btn ${used ? 'used' : isPending ? 'active' : planned ? 'planned' : ''}" data-spell-key="${sk}" ${used ? 'disabled' : ''}>
          ${sp.avatar} ${sp.name}(速${sp.spd}) ${used ? '已用' : isPending ? '→请点己方小旗' : planned ? `→${Eng.getPrimaryUnit(Eng.getFlagById(g, planned.targetFlagId))?.shortName} ✓` : ''}
        </button>
      `;
    }).join('');

    // 选中节点详情（含战争迷雾提示、基地血量与 X+2 矿场补刷信息）
    let nodeDetailHtml = `<div><strong>节点 ${selNodeView.nodeId}</strong>：`;
    const baseSideHere = selNodeView.nodeId === g.bases.blue.nodeId ? 'blue' : selNodeView.nodeId === g.bases.red.nodeId ? 'red' : null;
    if (!selNodeView.visible) {
      nodeDetailHtml += '当前处于战争迷雾中（仅显示已探索地形，无法探知敌军）。</div>';
    } else {
      const hereEnemies = selNodeView.enemyInfo;
      if (hereEnemies.length === 0 && selNodeView.myFlags.length === 0) {
        nodeDetailHtml += '视野内暂无部队。</div>';
      } else {
        nodeDetailHtml += '</div>';
        selNodeView.myFlags.forEach((f) => {
          const ms = f.members.map((m) => `${m.avatar}${m.shortName} ❤️${m.hp}/${m.maxHp} 🛡️${m.shield}`).join(' · ');
          nodeDetailHtml += `<div>${side === 'blue' ? '🔵' : '🔴'} 我方小旗：${ms}</div>`;
        });
        hereEnemies.forEach((ei) => {
          const dot = ei.side === 'blue' ? '🔵' : ei.side === 'red' ? '🔴' : '🟤';
          if (ei.detailed) {
            const ms = ei.members.map((m) => `${m.avatar}${m.name} ❤️${m.hp}/${m.maxHp}${m.shield > 0 ? ` 🛡️${m.shield}` : ''}`).join(' · ');
            nodeDetailHtml += `<div>${dot} 同格公开：${ms}${ei.stealthed ? ' (🌫️隐形不可选)' : ''}</div>`;
          } else {
            nodeDetailHtml += `<div>${dot} 视距侦察：发现 <strong>${ei.flagCount}</strong> 支敌方小旗（具体兵种与血量未进同格前保密）</div>`;
          }
        });
      }
      if (baseSideHere) {
        const bObj = g.bases[baseSideHere];
        nodeDetailHtml += `<div>🏰 ${baseSideHere === 'blue' ? '人类大本营 H' : '哥布林大本营 G'}：${bObj.hp === null ? '无敌' : `❤️${bObj.hp}/${bObj.maxHp} · 防御 ${g.config.BASE_DEF || 0}（仅受普攻）`}</div>`;
      }
      const mineHere = view.ordinaryMines.find((m) => m.nodeId === selNodeView.nodeId);
      if (mineHere) {
        const ownerTxt = mineHere.contested ? '争夺中' : mineHere.owner === 'blue' ? '蓝方控制' : mineHere.owner === 'red' ? '红方控制' : '无主';
        nodeDetailHtml += `<div>⛏️ 普通矿场：${ownerTxt} · 剩余 ${mineHere.remainingPayouts} 次（每次 +2 圣水）</div>`;
      }
    }
    if (g.mineRespawnQueue && g.mineRespawnQueue.length > 0) {
      const roundsTxt = g.mineRespawnQueue.map((q) => `R${q.respawnAtRound}`).join('、');
      nodeDetailHtml += `<div style="margin-top:4px;color:#fcd34d">⏳ 普通矿场补刷预约（X+2）：${roundsTxt} 回合初</div>`;
    }
    if (g.stalemateHints && g.stalemateHints.length > 0) {
      const hintTxt = g.stalemateHints.map((h) => `${h.nodeId}(连续${h.streak}回合零减血)`).join('、');
      nodeDetailHtml += `<div style="margin-top:4px;color:#fda4af">⚠️ 滞留对峙提示：${hintTxt}</div>`;
    }

    // 基地圣水增援商店（当前方）
    const myElixir = g.elixir[side];
    const shopHtml = Object.values(Eng.UNIT_TEMPLATES).map((tpl) => `
      <button type="button" class="sb-shop-btn sb-buy-unit" data-key="${tpl.key}" ${myElixir < tpl.cost || g.stage === 'finished' ? 'disabled' : ''}>
        <span class="sb-shop-label">${unitPortraitHtml(tpl.key, tpl.avatar, 'xs', tpl.factionKey)} ${tpl.name}</span>
        <span>${tpl.cost}水</span>
      </button>
    `).join('');

    const spellShopHtml = Object.values(Eng.SPELLS).map((sp) => {
      const owned = mySpells.owned.includes(sp.key);
      return `
        <button type="button" class="sb-shop-btn sb-buy-spell" data-skey="${sp.key}" ${owned || myElixir < sp.cost || g.stage === 'finished' ? 'disabled' : ''}>
          <span class="sb-shop-label">${unitPortraitHtml(sp.key, sp.avatar, 'xs', 'spell')} ${sp.name}</span>
          <span>${owned ? '已持有' : `${sp.cost}水`}</span>
        </button>
      `;
    }).join('');

    // 过滤战争迷雾战报日志：只展示 visibility === 'all' || visibility === side
    const visibleLogs = g.logs.filter((l) => l.visibility === 'all' || l.visibility === side).slice(-60).reverse();
    const logsHtml = visibleLogs.map((l) => `<div class="sb-log-item ${l.category}">[R${l.round}] ${l.text}</div>`).join('');

    const showTutBanner = Boolean(
      window.TutorialGuide &&
      !window.TutorialGuide.isBannerDismissed() &&
      !window.TutorialGuide.isOpen()
    );
    const tutorialBannerHtml = showTutBanner ? (ui.activeCampaign ? `
      <div class="tutorial-banner" id="sbTutorialBanner">
        <div class="tutorial-banner-text">
          <strong>💡 需要操作讲解？</strong>
          <span>当前正在进行教学战役，不会替换你的关卡进度。可随时打开「讲解当前局」逐步熟悉操作。</span>
        </div>
        <div class="sandbox-hud-group">
          <button type="button" class="btn btn-primary btn-xs" id="sbBannerStartGuide">💡 讲解当前局</button>
          <button type="button" class="btn btn-ghost btn-xs" id="sbBannerDismiss">✕ 不再提示</button>
        </div>
      </div>
    ` : `
      <div class="tutorial-banner" id="sbTutorialBanner">
        <div class="tutorial-banner-text">
          <strong>🎓 第一次上手觉得规则有点复杂？</strong>
          <span>可以开启 1 分钟分步新手引导，或直接进入只有 3 支小旗的精简教学局边玩边学！</span>
        </div>
        <div class="sandbox-hud-group">
          <button type="button" class="btn btn-primary btn-xs" id="sbBannerStartGuide">▶ 开启新手引导</button>
          <button type="button" class="btn btn-outline btn-xs" id="sbBannerStartDemo">🎮 3 旗精简教学局</button>
          <button type="button" class="btn btn-ghost btn-xs" id="sbBannerDismiss">✕ 不再提示</button>
        </div>
      </div>
    `) : '';

    const campaignBannerHtml = ui.activeCampaign ? `
      <div class="campaign-banner" id="sbCampaignBanner">
        <div class="campaign-banner-info">
          <strong>📖 ${ui.activeCampaign.title}</strong>
          <span>${ui.activeCampaign.objective}</span>
          ${ui.activeCampaign.optionalGoal ? `<span style="color:#fcd34d">⭐ 可选挑战：${ui.activeCampaign.optionalGoal}</span>` : ''}
          ${(ui.activeCampaign.runtimeHint || ui.activeCampaign.hint) ? `<small>💡 ${ui.activeCampaign.runtimeHint || ui.activeCampaign.hint}</small>` : ''}
        </div>
        <div class="campaign-banner-actions">
          <button type="button" class="btn btn-outline btn-xs" id="sbBtnRestartCampaign">↺ 重开本关</button>
          <button type="button" class="btn btn-ghost btn-xs" id="sbBtnBackTitleFromBanner">🏠 主菜单</button>
        </div>
      </div>
    ` : '';

    // 回合演播抽屉/条（仅展示玩家当前视野内可见的事件）
    const replayEvents = ui.replay.events || [];
    const curEvIdx = replayEvents.length > 0 ? Math.max(0, Math.min(ui.replay.index, replayEvents.length - 1)) : -1;
    const curReplayEv = curEvIdx >= 0 ? replayEvents[curEvIdx] : null;
    const phaseNameMap = {
      move: '行军',
      retreat: '脱战',
      mine: '矿场',
      magic: '法术',
      combat: '战斗'
    };
    const replayBarHtml = replayEvents.length > 0 ? `
      <div class="sb-replay-bar" id="sbReplayBar">
        <div class="sb-replay-top">
          <div class="sandbox-hud-group">
            <span class="sb-replay-badge">🎞 本回合演播 · ${phaseNameMap[curReplayEv?.phase] || '事件'}</span>
            <span>进度：<strong>${curEvIdx + 1} / ${replayEvents.length}</strong></span>
          </div>
          <div class="sb-replay-controls">
            <select id="sbReplaySpeedSel" class="speed-select" aria-label="演播倍速">
              <option value="1" ${ui.replaySpeed === 1 ? 'selected' : ''}>1× 正常</option>
              <option value="2" ${ui.replaySpeed === 2 ? 'selected' : ''}>2× 快速</option>
              <option value="0" ${ui.replaySpeed === 0 ? 'selected' : ''}>⚡ 瞬时</option>
            </select>
            <button type="button" class="btn btn-ghost btn-xs" id="sbBtnReplayRestart">⏮ 重播</button>
            <button type="button" class="btn btn-outline btn-xs" id="sbBtnReplayStep" ${curEvIdx >= replayEvents.length - 1 ? 'disabled' : ''}>⏭ 步进</button>
            <button type="button" class="btn btn-ghost btn-xs" id="sbBtnReplaySkip" ${curEvIdx >= replayEvents.length - 1 ? 'disabled' : ''}>⏩ 跳过</button>
          </div>
        </div>
        <div class="sb-replay-text">${curReplayEv ? `${curReplayEv.icon} ${curReplayEv.text}` : ''}</div>
      </div>
    ` : '';

    // 战后数据复盘卡片
    let victoryBanner = '';
    if (g.stage === 'finished') {
      const summary = Eng.getMatchSummary(g);
      const nextLv = (ui.activeCampaign && g.winner === 'blue' && ui.activeCampaign.id < 4 && window.DemoCampaign)
        ? window.DemoCampaign.getLevel(ui.activeCampaign.id + 1)
        : null;
      const topUnitsHtml = (summary.units || []).slice(0, 6).map((u) => `
        <div class="sb-unit-stat-row">
          ${unitPortraitHtml(u.templateKey, u.avatar, 'xs', u.side === 'red' ? 'goblin' : 'human')} <span><strong>${u.name}</strong>：输出 ${u.dmgDealt} · 击杀 ${u.kills} ${u.alive ? '（存活）' : '（阵亡）'}</span>
        </div>
      `).join('');
      const campNow = g.campaign || ui.activeCampaign;
      const optBadgeHtml = (campNow && g.winner === 'blue')
        ? (campNow.id === 3
            ? `<div class="sb-mvp-strip" style="background:rgba(56,189,248,0.14);border-color:rgba(56,189,248,0.45)">${summary.capturedNodes?.blueMines > 0 ? '⭐ 可选挑战达成：已抢占普通矿场滚起圣水！' : '☆ 可选挑战未达成：下次可先抢占 M5 普通矿场。'}</div>`
            : campNow.id === 4
              ? `<div class="sb-mvp-strip" style="background:rgba(56,189,248,0.14);border-color:rgba(56,189,248,0.45)">${summary.capturedNodes?.blueTower ? '⭐ 可选挑战达成：已控制 M5 哨塔获胜！' : '☆ 可选挑战未达成：绕路直推同样有效，下次可尝试抢占 M5 哨塔。'}</div>`
              : '')
        : '';
      const keyMomentHtml = summary.keyMoment
        ? `<div class="sb-mvp-strip" style="background:rgba(248,113,113,0.12);border-color:rgba(248,113,113,0.4)">⚡ 关键转折：${summary.keyMoment}</div>`
        : '';
      victoryBanner = `
        <div class="sb-card sb-summary-card" id="sbMatchSummary">
          <div class="sb-section-head">
            <h3>🏆 对局结束：${g.winner === 'blue' ? '🔵 蓝方（人类）获胜！' : g.winner === 'red' ? '🔴 红方（哥布林）获胜！' : '⚖ 双方同归于尽'}</h3>
            <span style="font-size:12px;color:#fde68a">种子 #${summary.seedLabel}</span>
          </div>
          <div style="font-size:12.5px">胜利原因：${summary.victoryReason} · 共进行 <strong>${summary.rounds}</strong> 回合</div>
          <div class="sb-summary-kpis">
            <div class="sb-summary-kpi">蓝方基地 HP<strong>${summary.bases.blue.hp === null ? '无敌' : `${summary.bases.blue.hp}/${summary.bases.blue.maxHp}`}</strong></div>
            <div class="sb-summary-kpi">红方基地 HP<strong>${summary.bases.red.hp === null ? '无敌' : `${summary.bases.red.hp}/${summary.bases.red.maxHp}`}</strong></div>
            <div class="sb-summary-kpi">矿场圣水（蓝/红）<strong>${summary.mineElixir.blue} / ${summary.mineElixir.red}</strong></div>
            <div class="sb-summary-kpi">总伤害（蓝/红）<strong>${summary.sideStats.blue.dmgDealt} / ${summary.sideStats.red.dmgDealt}</strong></div>
            <div class="sb-summary-kpi">总击杀（蓝/红）<strong>${summary.sideStats.blue.kills} / ${summary.sideStats.red.kills}</strong></div>
          </div>
          ${keyMomentHtml}
          ${optBadgeHtml}
          ${summary.mvpUnit ? `<div class="sb-mvp-strip">🏅 本场 MVP：<strong>${summary.mvpUnit.avatar} ${summary.mvpUnit.name}</strong>（输出 ${summary.mvpUnit.dmgDealt} · 击杀 ${summary.mvpUnit.kills}）</div>` : ''}
          ${topUnitsHtml ? `<div class="sb-unit-table">${topUnitsHtml}</div>` : ''}
          <div class="sb-summary-actions">
            ${nextLv ? `<button type="button" class="btn btn-primary btn-sm" id="sbBtnNextCampaign">▶ 挑战第 ${nextLv.id} 关</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" id="sbBtnReplaySameSeed">🔁 同种子再战</button>
            <button type="button" class="btn btn-primary btn-sm" id="sbBtnPlayAgain">🎲 随机新局</button>
            <button type="button" class="btn btn-ghost btn-sm" id="sbBtnExportJson">📥 导出战报 JSON</button>
            <button type="button" class="btn btn-ghost btn-sm" id="sbBtnReturnTitle">🏠 返回主菜单</button>
          </div>
        </div>
      `;
    }

    const orderedCount = myFlags.filter((f) => {
      const ord = g.orders[side].flags[f.id];
      return ord && (ord.type === 'move' || ord.type === 'retreat');
    }).length;
    const selHost = selFlag ? Eng.getPrimaryUnit(selFlag) : null;
    const selStatusTxt = selFlag && selHost ? `已选：${selHost.shortName} @ ${selFlag.nodeId}` : '未选小旗';
    const idleHintHtml = (ui.idleRounds >= 2 && myFlags.length > 0 && g.stage !== 'finished')
      ? `<div class="sb-idle-hint">💡 尚有可行动部队连续待命：请点击绿色节点下达行军，或使用圣水增援推进战局。</div>`
      : '';
    const shopAutoCollapsed = myElixir < 2 && !ui.shopExpanded;

    root.innerHTML = `
      ${hudHtml}
      ${campaignBannerHtml}
      ${tutorialBannerHtml}
      ${configDrawerHtml}
      ${victoryBanner}
      <div class="sandbox-workspace">
        <div class="sandbox-board-col">
          <div class="sandbox-map-card ${isNight ? 'night-mode' : ''}">
            <div class="map-legend">
              <div class="map-legend-items">
                <span>🟢 可达节点</span>
                <span>🟡 哨塔侦察</span>
                <span>🔴 同格交战</span>
                <span>⛏️ 矿场(2水×3)</span>
                <span>🗝️ 废矿(8水)</span>
                <span>🗼 哨塔(R15)</span>
              </div>
              <div>视角：<strong>${side === 'blue' ? '🔵 蓝方' : '🔴 红方'}</strong></div>
            </div>
            <div class="sandbox-svg-wrap" id="sbSvgWrap">
              ${buildSvgMapHtml(view)}
            </div>
            <div class="sb-quick-bar" id="sbQuickBar">
              <div class="sb-quick-status">
                <span>${selStatusTxt}</span>
                <span class="sb-quick-divider">·</span>
                <span>已下令 <strong>${orderedCount}/${myFlags.length}</strong> 旗</span>
              </div>
              <div class="sandbox-hud-group">
                ${spellBtnsHtml}
                <button type="button" class="btn btn-primary btn-sm" id="sbBtnCommit" ${g.stage === 'finished' ? 'disabled' : ''}>
                  ${g.config.mode === 'pvp' && side === 'blue' ? '🔒 锁定蓝方 → 红方' : '⚔️ 锁定指令并结算本回合'}
                </button>
              </div>
            </div>
          </div>
          ${replayBarHtml}
          ${idleHintHtml}

          <div class="sandbox-command-panel">
            <div class="sb-section-head">
              <h3>🚩 秘密调兵指令台（点击己方小旗后，再点击棋盘绿色节点下达「行军」或「脱战」）</h3>
            </div>
            <div class="sb-flag-grid">
              ${flagCardsHtml || '<div class="sb-flag-meta">当前无存活小旗。</div>'}
            </div>
          </div>
        </div>

        <div class="sb-side-col">
          <div class="sb-card">
            <div class="sb-section-head">
              <h3>🔎 节点侦察情报</h3>
            </div>
            <div class="sb-node-detail-box">${nodeDetailHtml}</div>
          </div>

          <div class="sb-card">
            <div class="sb-section-head">
              <h3>⛺ 大本营圣水兵营（余 ${myElixir} 圣水）</h3>
              ${myElixir < 2 ? `<button type="button" class="btn btn-ghost btn-xs" id="sbBtnToggleShop">${shopAutoCollapsed ? '展开兵营' : '收起'}</button>` : ''}
            </div>
            ${shopAutoCollapsed
              ? '<div style="font-size:12px;color:#94a3b8">当前圣水不足以购买增援，占领矿场或等待回收后可展开兵营。</div>'
              : `<div class="sb-shop-grid">${shopHtml}${spellShopHtml}</div>`}
          </div>

          <div class="sb-card">
            <div class="sb-section-head">
              <h3>📜 沙盘战报（遵守战争迷雾）</h3>
            </div>
            <div class="sb-log-box">${logsHtml || '<div class="sb-log-item">第 1 回合准备就绪，请调度三线部队！</div>'}</div>
          </div>
        </div>
      </div>
    `;

    bindSandboxEvents(root);
    if (ui.activeMode === 'sandbox' && g) {
      getAudio()?.syncSandboxTheme?.(g);
      window.DemoShell?.updateAudioUi?.();
    }
    window.TutorialGuide?.onUiUpdated?.(ui.activeMode);
  }

  function bindSandboxEvents(root) {
    const g = ui.game;
    const side = getViewerSide();

    root.querySelector('#sbModeSel')?.addEventListener('change', (e) => {
      ui.configDraft.mode = e.target.value;
      initNewSandboxGame();
    });
    root.querySelector('#sbDiffSel')?.addEventListener('change', (e) => {
      ui.configDraft.aiDifficulty = e.target.value;
      g.config.aiDifficulty = e.target.value;
      renderSandbox();
    });
    root.querySelector('#sbBtnConfig')?.addEventListener('click', () => {
      ui.showConfig = !ui.showConfig;
      renderSandbox();
    });
    root.querySelector('#sbCloseConfig')?.addEventListener('click', () => {
      ui.showConfig = false;
      renderSandbox();
    });
    root.querySelector('#sbApplyConfig')?.addEventListener('click', () => {
      ui.configDraft.startingElixir = Number(root.querySelector('#cfgElixir').value);
      ui.configDraft.FIRST_PLAYER = root.querySelector('#cfgFirstPlayer').value;
      ui.configDraft.nodeCapacity = Infinity;
      const hpRaw = root.querySelector('#cfgBaseHp').value;
      ui.configDraft.BASE_HP = hpRaw === 'null' ? null : Number(hpRaw);
      ui.showConfig = false;
      initNewSandboxGame();
    });

    root.querySelector('#sbBtnRestart')?.addEventListener('click', () => {
      if (ui.activeCampaign) startCampaignLevel(ui.activeCampaign);
      else initNewSandboxGame();
    });
    root.querySelector('#sbBtnRestartCampaign')?.addEventListener('click', () => {
      if (ui.activeCampaign) startCampaignLevel(ui.activeCampaign);
    });
    root.querySelector('#sbBtnBackTitleFromBanner')?.addEventListener('click', () => {
      clearReplayTimer();
      window.DemoShell?.openTitleScreen?.();
    });
    root.querySelector('#sbBtnPlayAgain')?.addEventListener('click', () => initNewSandboxGame());
    root.querySelector('#sbBtnReplaySameSeed')?.addEventListener('click', () => {
      if (ui.activeCampaign) startCampaignLevel(ui.activeCampaign);
      else initNewSandboxGame({ seed: g.seedNum });
    });
    root.querySelector('#sbBtnNextCampaign')?.addEventListener('click', () => {
      if (ui.activeCampaign && ui.activeCampaign.id < 4) {
        window.DemoShell?.launchCampaignLevel?.(ui.activeCampaign.id + 1);
      }
    });
    root.querySelector('#sbBtnExportJson')?.addEventListener('click', () => {
      window.DemoShell?.exportMatchJson?.(Eng.getMatchSummary(g));
    });
    root.querySelector('#sbBtnReturnTitle')?.addEventListener('click', () => {
      clearReplayTimer();
      window.DemoShell?.openTitleScreen?.();
    });

    root.querySelector('#sbReplaySpeedSel')?.addEventListener('change', (e) => {
      ui.replaySpeed = Number(e.target.value);
      if (ui.replaySpeed === 0) skipReplayToEnd();
    });
    root.querySelector('#sbBtnReplayRestart')?.addEventListener('click', () => {
      startReplayPlayback(ui.replay.events);
      renderSandbox();
    });
    root.querySelector('#sbBtnReplayStep')?.addEventListener('click', advanceReplayStep);
    root.querySelector('#sbBtnReplaySkip')?.addEventListener('click', skipReplayToEnd);
    root.querySelector('#sbBannerStartGuide')?.addEventListener('click', () => {
      window.TutorialGuide?.open('sandbox', 0);
      renderSandbox();
    });
    root.querySelector('#sbBannerStartDemo')?.addEventListener('click', () => {
      startTutorialScenario();
      window.TutorialGuide?.open('sandbox', 1);
    });
    root.querySelector('#sbBannerDismiss')?.addEventListener('click', () => {
      window.TutorialGuide?.dismissBanner();
      renderSandbox();
    });

    // 点击节点：若选中己方小旗且节点在可达范围则直接下达行军/脱战，否则查看节点情报
    root.querySelectorAll('.sb-node-group').forEach((el) => {
      el.addEventListener('click', () => {
        const nid = el.dataset.node;
        ui.selectedNodeId = nid;
        const reachable = getReachableForSelected();
        if (ui.selectedFlagId && reachable[nid] && g.stage !== 'finished') {
          const flag = Eng.getFlagById(g, ui.selectedFlagId);
          const engaged = g.flags.some((of) => of.nodeId === flag.nodeId && of.members.some((m) => m.alive) && of.side !== side);
          const type = engaged || ui.orderMode === 'retreat' ? 'retreat' : 'move';
          const res = Eng.submitFlagOrder(g, side, flag.id, { type, path: reachable[nid] });
          if (!res.ok) Eng.addSandboxLog?.(g, `⚠️ ${res.reason}`, side);
          else {
            ui.userInteracted = true;
            getAudio()?.playSfx?.('move');
            window.TutorialGuide?.notifyAction?.('move');
          }
          ui.orderMode = 'move';
        }
        renderSandbox();
      });
    });

    // 选小旗 / 给待释放法术选目标 / 挂载队友
    root.querySelectorAll('.sb-flag-card').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const fid = el.dataset.flagId;
        if (ui.pendingSpellKey) {
          Eng.submitSpellOrder(g, side, ui.pendingSpellKey, fid);
          ui.pendingSpellKey = null;
          renderSandbox();
          return;
        }
        if (ui.mountPickMode && ui.mountPickMode !== fid) {
          Eng.mountRiderOnFlag(g, side, ui.mountPickMode, fid);
          ui.mountPickMode = null;
          renderSandbox();
          return;
        }
        ui.selectedFlagId = fid;
        ui.orderMode = 'move';
        const f = Eng.getFlagById(g, fid);
        if (f) ui.selectedNodeId = f.nodeId;
        renderSandbox();
        // 窄屏下点选小旗自动将该小旗节点滚入棋盘可视区
        if (f && window.SandboxMap?.NODES?.[f.nodeId]) {
          const wrap = root.querySelector('#sbSvgWrap');
          const nodeObj = window.SandboxMap.NODES[f.nodeId];
          if (wrap && wrap.scrollWidth > wrap.clientWidth) {
            const targetX = (nodeObj.x / 1120) * wrap.scrollWidth - wrap.clientWidth / 2;
            wrap.scrollTo?.({ left: Math.max(0, targetX), behavior: 'smooth' });
          }
        }
      });
    });

    root.querySelectorAll('.sb-btn-stay').forEach((btn) => {
      btn.addEventListener('click', () => {
        Eng.submitFlagOrder(g, side, btn.dataset.fid, { type: 'stay' });
        ui.selectedFlagId = btn.dataset.fid;
        ui.orderMode = 'move';
        renderSandbox();
      });
    });

    root.querySelectorAll('.sb-btn-retreat').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedFlagId = btn.dataset.fid;
        ui.orderMode = 'retreat';
        renderSandbox();
      });
    });

    root.querySelectorAll('.sb-btn-mount').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mountFlag = Eng.getFlagById(g, btn.dataset.fid);
        const candidates = Eng.getPlayerFlags(g, side).filter(
          (cf) => cf.id !== mountFlag.id && cf.nodeId === mountFlag.nodeId && cf.members.length === 1
        );
        if (candidates.length === 1) {
          Eng.mountRiderOnFlag(g, side, mountFlag.id, candidates[0].id);
        } else if (candidates.length > 1) {
          ui.mountPickMode = mountFlag.id;
        }
        renderSandbox();
      });
    });

    root.querySelectorAll('.spell-dock-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sk = btn.dataset.spellKey;
        ui.pendingSpellKey = ui.pendingSpellKey === sk ? null : sk;
        renderSandbox();
      });
    });

    root.querySelectorAll('.sb-buy-unit').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = Eng.buyUnit(g, side, btn.dataset.key);
        if (res.ok) {
          ui.userInteracted = true;
          getAudio()?.playSfx?.('mine');
          ui.selectedFlagId = res.flag.id;
        }
        renderSandbox();
      });
    });

    root.querySelectorAll('.sb-buy-spell').forEach((btn) => {
      btn.addEventListener('click', () => {
        Eng.buySpell(g, side, btn.dataset.skey);
        renderSandbox();
      });
    });

    root.querySelector('#sbBtnToggleShop')?.addEventListener('click', () => {
      ui.shopExpanded = !ui.shopExpanded;
      renderSandbox();
    });
    root.querySelector('#sbBtnCommit')?.addEventListener('click', () => {
      if (g.stage === 'finished') return;
      if (g.config.mode === 'pvp' && g.stage === 'planning_blue') {
        g.stage = 'planning_red';
        const redFlags = Eng.getPlayerFlags(g, 'red');
        ui.selectedFlagId = redFlags[0]?.id || null;
        renderSandbox();
        return;
      }

      const blueFlagsNow = Eng.getPlayerFlags(g, 'blue');
      const hadBlueMoveOrder = blueFlagsNow.some((f) => {
        const ord = g.orders.blue.flags[f.id];
        return ord && (ord.type === 'move' || ord.type === 'retreat');
      });
      if (!hadBlueMoveOrder && blueFlagsNow.length > 0 && g.config.mode === 'pve') {
        ui.idleRounds = (ui.idleRounds || 0) + 1;
      } else {
        ui.idleRounds = 0;
      }

      if (g.config.mode === 'pve') {
        Eng.generateSandboxAiOrders(g, 'red');
      }
      ui.userInteracted = true;
      Eng.resolveRound(g);
      getAudio()?.playSfx?.('lock');
      const visibleEvents = Eng.getVisibleRoundEvents ? Eng.getVisibleRoundEvents(g, 'blue') : [];
      if (visibleEvents.some((e) => e.killed)) getAudio()?.playSfx?.('death');
      else if (visibleEvents.some((e) => e.phase === 'combat')) getAudio()?.playSfx?.('slash');
      else if (visibleEvents.some((e) => e.phase === 'mine')) getAudio()?.playSfx?.('mine');
      startReplayPlayback(visibleEvents);

      if (g.stage !== 'finished') {
        Eng.startNextRound(g);
        getAudio()?.syncSandboxTheme?.(g);
        window.DemoShell?.updateAudioUi?.();
      } else if (!g.recordedFinish) {
        g.recordedFinish = true;
        ui.recordedFinish = true;
        const summary = Eng.getMatchSummary(g);
        window.DemoShell?.onSandboxMatchFinished?.(summary, g.campaign || ui.activeCampaign);
      }
      const nextFlags = Eng.getPlayerFlags(g, 'blue');
      if (!ui.selectedFlagId || !Eng.getFlagById(g, ui.selectedFlagId)?.members.some((m) => m.alive)) {
        ui.selectedFlagId = nextFlags[0]?.id || null;
      }
      window.TutorialGuide?.notifyAction?.('commit');
      renderSandbox();
    });
  }

  window.SandboxUIController = {
    startNewGame: (cfgPatch = {}) => {
      ui.activeMode = 'sandbox';
      ui.userInteracted = true;
      $('btnSwitchSandbox')?.classList.add('active');
      $('btnSwitchArena')?.classList.remove('active');
      $('sandboxApp')?.classList.remove('hidden');
      $('mainLayout')?.classList.add('hidden');
      $('timelineBar')?.classList.add('hidden');
      $('phaseTracker')?.classList.add('hidden');
      initNewSandboxGame(cfgPatch);
    },
    startCampaignLevel,
    startTutorialScenario,
    hasActiveGame: () => Boolean(ui.game && ui.game.stage !== 'finished' && (ui.userInteracted || ui.game.round > 1 || ui.activeCampaign)),
    getActiveCampaign: () => (ui.game && ui.game.campaign) || ui.activeCampaign || null,
    getActiveMode: () => ui.activeMode,
    getGame: () => ui.game,
    switchTopMode
  };

  // 绑定顶栏模式切换按钮并在浏览器默认展示棋盘沙盘 V1.0
  $('btnSwitchSandbox')?.addEventListener('click', () => switchTopMode('sandbox'));
  $('btnSwitchArena')?.addEventListener('click', () => switchTopMode('arena'));

  switchTopMode('sandbox');
})();
