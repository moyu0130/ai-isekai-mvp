/**
 * 《AI 异世界》交互式新手引导与精简教学局控制器（支持棋盘沙盘 V1.0 与经典竞技场）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.TutorialGuide = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const STORAGE_KEY_SEEN = 'ai_isekai_tutorial_seen_v1';
  const STORAGE_KEY_BANNER = 'ai_isekai_tutorial_banner_dismissed_v1';

  const SANDBOX_STEPS = [
    {
      id: 'sb-goal',
      title: '胜负目标与三线地图',
      selector: '.sandbox-hud, .sandbox-map-card',
      body: '摧毁敌方大本营 G（默认 150 生命，仅受普攻）或消灭敌方全部有效战力即获胜！棋盘共 37 个节点（H/G 基地 + 上中下三路 + 四处换线岔路），任意格均可驻扎多支小旗无容量上限。',
      bullets: [
        '🔵 蓝方（人类）从 H 出发，🔴 红方（哥布林）从 G 出发。',
        '💡 新手推荐先点下方「开启 3 旗精简教学局」边看边练！'
      ],
      offerDemoBtn: true
    },
    {
      id: 'sb-move',
      title: '选旗与行军（动手试试）',
      selector: '.sb-flag-grid, .sandbox-svg-wrap',
      body: '每回合在「秘密调兵指令台」点击一支己方小旗卡片，再点击棋盘上带绿色数字角标的节点下达「行军」指令（步数按基础移速 ceil(移速/5) 计算）。',
      bullets: [
        '⚔️ 途中遇到敌军或进入敌方大本营会立刻停步。',
        '⚠️ 本回合移动过的小旗不能再攻击、格挡或躲闪。'
      ],
      taskAction: 'move',
      taskLabel: '动手试一试：选一支己方小旗，点击棋盘绿色节点下达一次「行军」或「脱战」指令'
    },
    {
      id: 'sb-vision',
      title: '昼夜视野与战争迷雾',
      selector: '.sb-pill.day, .sb-pill.night, .sb-node-detail-box',
      body: '对局按「7 回合白天 ↔ 7 回合黑夜」循环：白天互见 3 步（塔矿 6 步），黑夜互见 2 步（塔矿 4 步）；敌占格会遮挡其后方视野。',
      bullets: [
        '👀 普通互见仅显示敌旗所在格与旗数（隐藏兵种与血量）。',
        '🔎 双方处于同格交战时才会公开具体角色、血量与护盾；点击任意格可在右侧查看侦察情报。'
      ]
    },
    {
      id: 'sb-economy',
      title: '圣水经济、矿场与第 15 回合哨塔',
      selector: '.sb-shop-grid',
      body: '圣水由部队与场外法术共用，在右侧「大本营圣水兵营」可随时增援新兵。积极抢占地图据点可滚起经济雪球：',
      bullets: [
        '⛏️ 普通矿场（最多 2 个）：终点独自停留首回合立即 +2 费，每矿 3 次共 6 费；耗尽于 X 回合消失，X+2 回合异地补刷；同回合双方到达进入争夺 0 收入。',
        '🗝️ 隐秘废矿：双倍视距发现位置，击败 2 名食人魔守军立即一次性得 +8 费（双灭则 0 奖）。',
        '🗼 哨塔（第 15 回合）：清剿 2 名不重生守军占领后，获单向 6/4 步侦察，并在该格开战时为己方在场单位发放一次 +5 护盾。'
      ]
    },
    {
      id: 'sb-combat',
      title: '同格战斗、嘲讽与脱战',
      selector: '.sandbox-command-panel',
      body: '同格战斗按「盾卫先制嘲讽 → 高移速优先（同速固定蓝/红先手不轮换）」结算！原地留守方先打移动入格方。',
      bullets: [
        '💨 交战中若想保住核心单位，点击卡片上的「💨 脱战」选相邻安全节点撤退（被嘲讽或混乱时禁止脱战）。',
        '✨ 指令台上方快捷按钮可对友军施放「神圣护符」或「隐形法术」（独自参战时不可新施隐形）。'
      ]
    },
    {
      id: 'sb-commit',
      title: '锁定回合开始实战！',
      selector: '#sbBtnCommit',
      body: '所有行军、撤退与场外法术就绪后，点击「锁定指令并结算本回合」即可同时揭牌推演全阶段，并在右侧查看遵守战争迷雾的战报。',
      bullets: [
        '✅ 随时可点击顶栏「🎓 新手引导」重开本向导，或点「📖 规则速查」查看全部 10 名角色数值。'
      ],
      taskAction: 'commit',
      taskLabel: '动手试一试：点击「锁定指令并结算本回合」完成 1 个完整回合的推演'
    }
  ];

  const ARENA_STEPS = [
    {
      id: 'ar-draft',
      title: '战前编队与快捷预设',
      selector: '#presetBar, #aiDifficultyBar',
      body: '经典竞技场跳过行军直接在单战场决胜。新手可直接点击「快速预设」一键配好 10 角色与场外法术，并选择「🌱 轻松」或「⚔️ 标准」AI 难度。',
      bullets: [
        '💧 角色与场外法术共用编队总费用上限，超支将禁止开战。',
        '🐺 座狼（1骑）与 🐗 丛林野猪（2骑）可在首回合合体承载骑手分摊全部伤害。'
      ]
    },
    {
      id: 'ar-timeline',
      title: '同步暗选与移速时间轴',
      selector: '#timelineBar, #actionPanel',
      body: '每轮先暗选各自技能与目标，随后按「盾卫嘲讽先制 → 移速高到低」结算，先手击杀会直接截断后手单位本轮待执行的动作。',
      bullets: [
        '⚡ 顶栏时间轴实时展示基础移速序与真实结算队列。',
        '🛡️ 被嘲讽命中后当轮即刻改向攻击盾卫，并锁定至本回合末。'
      ]
    },
    {
      id: 'ar-ap',
      title: '攻速（AP）与多小轮博弈',
      selector: '#battleStage',
      body: '一个回合分为多个小轮次，每名角色每次主动出手消耗对应攻速（通常 1 AP），直到全场存活角色攻速耗尽才进入下一回合。',
      bullets: [
        '✨ 「神圣护符」与「隐形法术」为整场限用 1 次的场外法术，不消耗角色攻速。',
        '☠️ 若连续 4 回合零掉血或到达第 10 回合后，触发递增真实疲劳扣血防止无限刮痧。'
      ]
    },
    {
      id: 'ar-tools',
      title: '步进复盘与速查手册',
      selector: '.speed-controls, #btnToggleGuide',
      body: '勾选右上时间轴的「逐条步进」可放慢每一步动手细节（支持 1×~⚡瞬时倍速）；随时点击「📖 规则速查」查看全部 10 名角色技能公式。',
      bullets: [
        '⌨️ 支持快捷键：1-5 选技能、Q/E 切单位、Ctrl+Enter 锁定、Esc 取消。'
      ]
    }
  ];

  const state = {
    open: false,
    mode: 'sandbox',
    stepIndex: 0,
    completedTasks: {},
    bannerDismissed: false,
    escBound: false
  };

  function safeReadStorage(key) {
    try {
      if (typeof localStorage === 'undefined') return null;
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeWriteStorage(key, val) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, String(val));
      }
    } catch (_) {
      // Ignore storage errors in restricted environments
    }
  }

  state.bannerDismissed = safeReadStorage(STORAGE_KEY_BANNER) === '1';

  function getSteps(mode) {
    return mode === 'arena' ? ARENA_STEPS : SANDBOX_STEPS;
  }

  function clearSpotlights() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.tutorial-spotlight').forEach((el) => {
      el.classList.remove('tutorial-spotlight');
    });
  }

  function isElementVisible(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains('hidden')) return false;
    return true;
  }

  function applySpotlightForStep(step) {
    clearSpotlights();
    if (typeof document === 'undefined' || !step || !step.selector) return;
    const matched = Array.from(document.querySelectorAll(step.selector)).filter(isElementVisible);
    if (matched.length === 0) return;
    matched.forEach((el) => el.classList.add('tutorial-spotlight'));
    if (typeof matched[0].scrollIntoView === 'function') {
      try {
        matched[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch (_) {
        matched[0].scrollIntoView();
      }
    }
  }

  function renderDock() {
    if (typeof document === 'undefined') return;
    const dock = document.getElementById('tutorialDock');
    if (!dock) return;

    if (!state.open) {
      dock.classList.add('hidden');
      clearSpotlights();
      return;
    }

    const steps = getSteps(state.mode);
    const idx = Math.max(0, Math.min(state.stepIndex, steps.length - 1));
    state.stepIndex = idx;
    const step = steps[idx];
    const modeLabel = state.mode === 'arena' ? '⚔️ 经典竞技场' : '🗺️ 棋盘沙盘 V1.0';
    const otherMode = state.mode === 'arena' ? 'sandbox' : 'arena';
    const otherLabel = state.mode === 'arena' ? '切到沙盘引导' : '切到竞技场引导';
    const taskDone = step.taskAction ? Boolean(state.completedTasks[step.taskAction]) : false;

    const dotsHtml = steps
      .map((s, i) => {
        const cls = i === idx ? 'active' : i < idx ? 'done' : '';
        return `<button type="button" class="tut-dot ${cls}" data-tut-step="${i}" title="${s.title}" aria-label="第 ${i + 1} 步：${s.title}"></button>`;
      })
      .join('');

    const bulletsHtml = (step.bullets || [])
      .map((b) => `<li>${b}</li>`)
      .join('');

    const taskHtml = step.taskLabel
      ? `<div class="tut-task ${taskDone ? 'completed' : ''}">${taskDone ? '✅ 已完成本步实操！可继续下一步' : `🎯 ${step.taskLabel}`}</div>`
      : '';

    const inCampaign = Boolean(
      typeof window !== 'undefined' &&
      window.SandboxUIController?.getActiveCampaign?.()
    );
    const demoBtnHtml = step.offerDemoBtn && state.mode === 'sandbox'
      ? (inCampaign
          ? '<span style="font-size:11px;color:#fde68a">当前已在教学战役中，请直接操作本局</span>'
          : '<button type="button" class="btn btn-outline btn-xs" id="tutBtnDemoScenario">🎮 加载 3 旗精简教学局</button>')
      : '';

    dock.innerHTML = `
      <div class="tut-head">
        <div class="tut-head-left">
          <span class="tut-badge">🎓 新手引导 · ${modeLabel}</span>
          <span class="tut-counter">${idx + 1} / ${steps.length}</span>
        </div>
        <div class="tut-head-actions">
          <button type="button" class="btn btn-ghost btn-xs" id="tutBtnSwitchMode" data-other="${otherMode}">${otherLabel}</button>
          <button type="button" class="icon-close" id="tutBtnClose" aria-label="关闭新手引导">✕</button>
        </div>
      </div>
      <div class="tut-dots">${dotsHtml}</div>
      <h4 class="tut-title">${step.title}</h4>
      <p class="tut-body">${step.body}</p>
      ${bulletsHtml ? `<ul class="tut-bullets">${bulletsHtml}</ul>` : ''}
      ${taskHtml}
      <div class="tut-footer">
        <div class="tut-footer-left">
          ${demoBtnHtml}
        </div>
        <div class="tut-footer-right">
          <button type="button" class="btn btn-ghost btn-xs" id="tutBtnPrev" ${idx === 0 ? 'disabled' : ''}>← 上一步</button>
          ${idx < steps.length - 1
            ? '<button type="button" class="btn btn-primary btn-xs" id="tutBtnNext">下一步 →</button>'
            : '<button type="button" class="btn btn-primary btn-xs" id="tutBtnFinish">✓ 完成引导</button>'}
        </div>
      </div>
    `;

    dock.classList.remove('hidden');
    applySpotlightForStep(step);

    dock.querySelector('#tutBtnClose')?.addEventListener('click', () => close(true));
    dock.querySelector('#tutBtnFinish')?.addEventListener('click', () => close(true));
    dock.querySelector('#tutBtnPrev')?.addEventListener('click', () => prev());
    dock.querySelector('#tutBtnNext')?.addEventListener('click', () => next());
    dock.querySelector('#tutBtnSwitchMode')?.addEventListener('click', () => {
      if (typeof window !== 'undefined' && window.SandboxUIController?.switchTopMode) {
        window.SandboxUIController.switchTopMode(otherMode);
      }
      open(otherMode, 0);
    });
    dock.querySelector('#tutBtnDemoScenario')?.addEventListener('click', () => {
      if (typeof window !== 'undefined' && window.SandboxUIController?.startTutorialScenario) {
        window.SandboxUIController.startTutorialScenario();
      }
      open('sandbox', 1);
    });
    dock.querySelectorAll('[data-tut-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        goTo(Number(btn.dataset.tutStep));
      });
    });
  }

  function open(mode = null, stepIndex = 0) {
    const inferredMode =
      mode ||
      (typeof window !== 'undefined' && window.SandboxUIController?.getActiveMode
        ? window.SandboxUIController.getActiveMode()
        : state.mode);
    state.mode = inferredMode === 'arena' ? 'arena' : 'sandbox';
    const steps = getSteps(state.mode);
    state.stepIndex = Math.max(0, Math.min(Number(stepIndex) || 0, steps.length - 1));
    state.open = true;
    renderDock();
    return getState();
  }

  function close(markSeen = true) {
    state.open = false;
    if (markSeen) safeWriteStorage(STORAGE_KEY_SEEN, '1');
    renderDock();
    return getState();
  }

  function next() {
    const steps = getSteps(state.mode);
    if (!state.open) return open(state.mode, 0);
    if (state.stepIndex < steps.length - 1) {
      state.stepIndex += 1;
      renderDock();
    } else {
      close(true);
    }
    return getState();
  }

  function prev() {
    if (!state.open) return getState();
    if (state.stepIndex > 0) {
      state.stepIndex -= 1;
      renderDock();
    }
    return getState();
  }

  function goTo(idx) {
    const steps = getSteps(state.mode);
    state.stepIndex = Math.max(0, Math.min(Number(idx) || 0, steps.length - 1));
    if (state.open) renderDock();
    return getState();
  }

  function notifyAction(actionKey) {
    if (!actionKey) return false;
    state.completedTasks[actionKey] = true;
    if (state.open) renderDock();
    return true;
  }

  function onUiUpdated(activeMode) {
    if (!state.open) return;
    if (activeMode && (activeMode === 'sandbox' || activeMode === 'arena') && activeMode !== state.mode) {
      state.mode = activeMode;
      state.stepIndex = 0;
    }
    renderDock();
  }

  function isOpen() {
    return state.open;
  }

  function isBannerDismissed() {
    return state.bannerDismissed;
  }

  function dismissBanner() {
    state.bannerDismissed = true;
    safeWriteStorage(STORAGE_KEY_BANNER, '1');
    return true;
  }

  function resetProgress() {
    state.completedTasks = {};
    state.bannerDismissed = false;
    state.stepIndex = 0;
    safeWriteStorage(STORAGE_KEY_BANNER, '0');
    safeWriteStorage(STORAGE_KEY_SEEN, '0');
    if (state.open) renderDock();
  }

  function getState() {
    const steps = getSteps(state.mode);
    return {
      open: state.open,
      mode: state.mode,
      stepIndex: state.stepIndex,
      totalSteps: steps.length,
      currentStep: steps[state.stepIndex] || null,
      completedTasks: { ...state.completedTasks },
      bannerDismissed: state.bannerDismissed
    };
  }

  function initDomBindings() {
    if (typeof document === 'undefined') return;
    const btn = document.getElementById('btnStartTutorial');
    if (btn && !btn.dataset.tutBound) {
      btn.dataset.tutBound = '1';
      btn.addEventListener('click', () => {
        if (state.open) {
          close(true);
        } else {
          const curMode = typeof window !== 'undefined' && window.SandboxUIController?.getActiveMode
            ? window.SandboxUIController.getActiveMode()
            : 'sandbox';
          open(curMode, 0);
        }
      });
    }
    if (!state.escBound) {
      state.escBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.open) {
          close(true);
        }
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDomBindings);
    } else {
      initDomBindings();
    }
  }

  return {
    SANDBOX_STEPS,
    ARENA_STEPS,
    open,
    close,
    next,
    prev,
    goTo,
    notifyAction,
    onUiUpdated,
    isOpen,
    isBannerDismissed,
    dismissBanner,
    resetProgress,
    getState,
    initDomBindings
  };
});
