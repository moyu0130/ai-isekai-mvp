/**
 * 《AI 异世界》Demo M2 游戏壳控制器
 * 负责：标题页主菜单、4 关教学战役入口、图鉴与战绩档案弹窗、战后复盘与 JSON 战报导出
 */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  const $ = (id) => document.getElementById(id);

  const DIFF_LABELS = {
    easy: '轻松',
    normal: '标准',
    hard: '困难',
    master: '大师'
  };

  const shellState = {
    selectedDiff: 'normal',
    archiveTab: 'codex', // 'codex' | 'stats' | 'decks'
    lastArenaSummary: null,
    lastArenaCampaign: null
  };

  function getStorage() {
    return window.DemoStorage || null;
  }

  function getCampaign() {
    return window.DemoCampaign || null;
  }

  function getTemplates() {
    return window.GameTemplates || null;
  }

  function fmtWinRate(w, l, d) {
    const total = w + l + d;
    if (!total) return '—';
    return `${Math.round((w / total) * 100)}%`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureShellDom() {
    if (!$('demoTitleScreen')) {
      const overlay = document.createElement('section');
      overlay.id = 'demoTitleScreen';
      overlay.className = 'demo-title-overlay hidden';
      overlay.setAttribute('aria-label', '主菜单');
      document.body.appendChild(overlay);
    }

    if (!$('archiveModal')) {
      const modal = document.createElement('div');
      modal.id = 'archiveModal';
      modal.className = 'modal-backdrop hidden';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'archiveModalTitle');
      modal.innerHTML = `
        <div class="modal-card archive-card">
          <div class="modal-header">
            <h3 id="archiveModalTitle">📚 图鉴、战绩与自定义阵容档案</h3>
            <button type="button" class="icon-close" id="btnCloseArchive" aria-label="关闭">✕</button>
          </div>
          <div class="archive-tabs" role="tablist">
            <button type="button" class="archive-tab-btn active" data-tab="codex">📖 角色与法术图鉴</button>
            <button type="button" class="archive-tab-btn" data-tab="stats">📊 战绩与历史</button>
            <button type="button" class="archive-tab-btn" data-tab="decks">🗂 自定义阵容</button>
          </div>
          <div class="archive-body" id="archiveBody"></div>
          <div class="modal-actions">
            <button type="button" class="btn btn-primary" id="btnArchiveDone">关闭</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      modal.querySelector('#btnCloseArchive')?.addEventListener('click', closeArchiveModal);
      modal.querySelector('#btnArchiveDone')?.addEventListener('click', closeArchiveModal);
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeArchiveModal();
      });
      modal.querySelectorAll('.archive-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          shellState.archiveTab = btn.dataset.tab;
          renderArchiveContent();
        });
      });
    }
  }

  function renderTitleScreen() {
    ensureShellDom();
    const overlay = $('demoTitleScreen');
    if (!overlay) return;

    const storage = getStorage();
    const save = storage ? storage.loadSave() : {
      campaign: { completedLevels: [], unlockedLevel: 1 },
      stats: { totalMatches: 0, wins: 0, losses: 0, draws: 0 }
    };
    const camp = getCampaign();
    const levels = camp ? camp.getAllLevels() : [];
    const clearedSet = new Set(save.campaign.completedLevels || []);
    const unlocked = Math.max(1, Number(save.campaign.unlockedLevel) || 1);

    const campaignHtml = levels.map((lv) => {
      const isCleared = clearedSet.has(lv.id);
      const isUnlocked = lv.id <= unlocked || isCleared;
      const statusText = isCleared ? '✅ 已通关' : isUnlocked ? '▶ 可挑战' : '🔒 未解锁';
      return `
        <button type="button" class="demo-campaign-card ${isCleared ? 'cleared' : ''}" data-level="${lv.id}" ${isUnlocked ? '' : 'disabled'}>
          <div class="demo-campaign-top">
            <span>${escapeHtml(lv.badge || (lv.mode === 'sandbox' ? '沙盘' : '竞技场'))}</span>
            <span>${statusText}</span>
          </div>
          <div class="demo-campaign-title">${escapeHtml(lv.title)}</div>
          <div class="demo-campaign-sub">${escapeHtml(lv.subtitle)}</div>
        </button>
      `;
    }).join('');

    const diffPillsHtml = ['easy', 'normal', 'hard', 'master'].map((key) => `
      <button type="button" class="demo-diff-pill ${shellState.selectedDiff === key ? 'active' : ''}" data-diff="${key}">
        ${DIFF_LABELS[key]}
      </button>
    `).join('');

    overlay.innerHTML = `
      <div class="demo-title-card">
        <div class="demo-title-hero">
          <div class="demo-title-brand">
            <div class="demo-title-emblem" aria-hidden="true">⚔</div>
            <div>
              <h1>AI 异世界 <span class="demo-version-pill">DEMO v1.2 · M2</span></h1>
              <p>同步暗牌 · 战争迷雾 · 多轮攻速博弈 · 离线可安装 PWA</p>
            </div>
          </div>
          <div class="demo-title-stats">
            <div class="demo-stat-chip">战役进度：<strong>${clearedSet.size} / 4</strong></div>
            <div class="demo-stat-chip">历史对局：<strong>${save.stats.totalMatches}</strong></div>
            <div class="demo-stat-chip">总胜率：<strong>${fmtWinRate(save.stats.wins, save.stats.losses, save.stats.draws)}</strong></div>
          </div>
        </div>

        <div class="demo-menu-grid">
          <section class="demo-menu-section featured">
            <div class="demo-section-head">
              <h2>📖 4 关教学战役（推荐首次游玩）</h2>
              <span class="demo-section-badge">循序解锁 ${clearedSet.size}/4</span>
            </div>
            <div class="demo-campaign-list">
              ${campaignHtml || '<div class="demo-campaign-sub">战役模块未加载。</div>'}
            </div>
          </section>

          <section class="demo-entry-stack">
            <div class="demo-entry-card primary">
              <h3>🗺️ 棋盘沙盘（主推模式）</h3>
              <p>三线大地图、战争迷雾、普通矿场与隐秘废矿、第 15 回合暗夜哨塔与基地攻城。</p>
              <div class="demo-entry-row">
                <div class="demo-diff-pills">${diffPillsHtml}</div>
                <button type="button" class="btn btn-primary" id="btnTitleEnterSandbox">开始沙盘</button>
              </div>
            </div>

            <div class="demo-entry-card">
              <h3>⚔️ 经典竞技场（快节奏）</h3>
              <p>双阵营同步暗选开牌，纯享 10 角色与 2 张场外法术的移速截断与技能连锁博弈。</p>
              <div class="demo-entry-row">
                <button type="button" class="btn btn-outline" id="btnTitleEnterArena">进入竞技场</button>
              </div>
            </div>

            <div class="demo-entry-card">
              <h3>📚 图鉴与战绩档案</h3>
              <p>查看 V1.0 全角色/法术图鉴、历史胜负记录、最近 20 局种子复现与自定义阵容槽（最多 6 套）。</p>
              <div class="demo-entry-row">
                <button type="button" class="btn btn-ghost" id="btnTitleOpenArchive">打开档案</button>
                <button type="button" class="btn btn-ghost" id="btnTitleDismiss">继续当前对局</button>
              </div>
            </div>
          </section>
        </div>

        <div class="demo-title-footer">
          <span>入口顺序：主菜单 → 4 关教学战役 → 棋盘沙盘 → 经典竞技场 → 图鉴档案</span>
          <span>数据保存于本地浏览器 localStorage（离线可用）</span>
        </div>
      </div>
    `;

    overlay.querySelectorAll('.demo-campaign-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const levelNum = Number(btn.dataset.level);
        launchCampaignLevel(levelNum);
      });
    });

    overlay.querySelectorAll('.demo-diff-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        shellState.selectedDiff = btn.dataset.diff;
        renderTitleScreen();
      });
    });

    overlay.querySelector('#btnTitleEnterSandbox')?.addEventListener('click', () => {
      closeTitleScreen();
      window.SandboxUIController?.startNewGame?.({ aiDifficulty: shellState.selectedDiff });
    });

    overlay.querySelector('#btnTitleEnterArena')?.addEventListener('click', () => {
      closeTitleScreen();
      window.ArenaController?.clearScenario?.();
      window.SandboxUIController?.switchTopMode?.('arena');
    });

    overlay.querySelector('#btnTitleOpenArchive')?.addEventListener('click', () => {
      openArchiveModal('codex');
    });

    overlay.querySelector('#btnTitleDismiss')?.addEventListener('click', () => {
      closeTitleScreen();
    });
  }

  function openTitleScreen() {
    renderTitleScreen();
    $('demoTitleScreen')?.classList.remove('hidden');
  }

  function closeTitleScreen() {
    $('demoTitleScreen')?.classList.add('hidden');
  }

  function launchCampaignLevel(levelNum) {
    const camp = getCampaign();
    const lv = camp ? camp.getLevel(levelNum) : null;
    if (!lv) return false;

    closeTitleScreen();
    if (lv.mode === 'sandbox') {
      window.SandboxUIController?.startCampaignLevel?.(lv);
      return true;
    }

    window.SandboxUIController?.switchTopMode?.('arena');
    if (window.ArenaController?.launchScenario) {
      void window.ArenaController.launchScenario({
        campaignLevel: lv.id,
        mode: 'pve',
        difficulty: lv.difficulty,
        seed: lv.seed,
        title: lv.title,
        objective: lv.objective,
        hint: lv.hint,
        blueUnits: lv.blueUnits,
        blueSpells: lv.blueSpells,
        redUnits: lv.redUnits,
        redSpells: lv.redSpells
      });
      return true;
    }
    return false;
  }

  function openArchiveModal(tab = 'codex') {
    ensureShellDom();
    shellState.archiveTab = tab;
    renderArchiveContent();
    $('archiveModal')?.classList.remove('hidden');
  }

  function closeArchiveModal() {
    $('archiveModal')?.classList.add('hidden');
  }

  function renderArchiveContent() {
    const modal = $('archiveModal');
    const body = $('archiveBody');
    if (!modal || !body) return;

    modal.querySelectorAll('.archive-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === shellState.archiveTab);
    });

    const storage = getStorage();
    const save = storage ? storage.loadSave() : null;

    if (shellState.archiveTab === 'codex') {
      const tpl = getTemplates();
      const unitEntries = tpl ? Object.values(tpl.UNIT_TEMPLATES) : [];
      const spellEntries = tpl ? Object.values(tpl.SPELLS) : [];

      const unitsHtml = unitEntries.map((u) => {
        const skillsHtml = (u.skills || []).map((sk) => {
          const tag = sk.isSkill ? '主动' : '普攻';
          return `<li><strong>[${tag}] ${escapeHtml(sk.name)}</strong>：${escapeHtml(sk.desc || '')}</li>`;
        }).join('');
        return `
          <div class="codex-item">
            <div class="codex-head">
              <span>${escapeHtml(u.avatar)} ${escapeHtml(u.name)}</span>
              <span>${u.cost} 费</span>
            </div>
            <div class="codex-stats">HP ${u.maxHp} · 攻 ${u.atk} · 攻速 ${u.maxAp} · 移速 ${u.spd} · 闪避 ${u.dodge}</div>
            ${u.passive ? `<div style="color:#fde68a;font-size:11.5px">被动：${escapeHtml(u.passive)}</div>` : ''}
            <ul class="codex-skills">${skillsHtml}</ul>
          </div>
        `;
      }).join('');

      const spellsHtml = spellEntries.map((sp) => `
        <div class="codex-item">
          <div class="codex-head">
            <span>${escapeHtml(sp.avatar)} ${escapeHtml(sp.name)}</span>
            <span>${sp.cost} 费 · 移速 ${sp.spd}</span>
          </div>
          <div style="color:#cbd5e1;font-size:11.5px">${escapeHtml(sp.desc || '')}</div>
        </div>
      `).join('');

      body.innerHTML = `
        <h4 style="margin:0;color:#f8e3a3">角色图鉴（10 名 · V1.0 原数值）</h4>
        <div class="codex-grid">${unitsHtml}</div>
        <h4 style="margin:6px 0 0;color:#f8e3a3">场外法术（2 张）</h4>
        <div class="codex-grid">${spellsHtml}</div>
      `;
      return;
    }

    if (shellState.archiveTab === 'stats') {
      if (!save) {
        body.innerHTML = '<div style="color:#94a3b8">本地存档模块未加载。</div>';
        return;
      }
      const s = save.stats;
      const modeRows = ['sandbox', 'arena', 'campaign'].map((m) => {
        const label = m === 'sandbox' ? '棋盘沙盘' : m === 'arena' ? '经典竞技场' : '教学战役';
        const d = s.byMode[m] || { wins: 0, losses: 0, draws: 0 };
        return `<tr><td>${label}</td><td>${d.wins}</td><td>${d.losses}</td><td>${d.draws}</td><td>${fmtWinRate(d.wins, d.losses, d.draws)}</td></tr>`;
      }).join('');

      const diffRows = ['easy', 'normal', 'hard', 'master'].map((k) => {
        const d = s.byDifficulty[k] || { wins: 0, losses: 0, draws: 0 };
        return `<tr><td>${DIFF_LABELS[k]}</td><td>${d.wins}</td><td>${d.losses}</td><td>${d.draws}</td><td>${fmtWinRate(d.wins, d.losses, d.draws)}</td></tr>`;
      }).join('');

      const recentRows = (save.recentMatches || []).map((rec) => {
        const modeLabel = rec.mode === 'sandbox' ? '沙盘' : rec.mode === 'arena' ? '竞技场' : '战役';
        const outcomeLabel = rec.outcome === 'win' ? '胜' : rec.outcome === 'loss' ? '负' : '平';
        const outcomeCls = `outcome-${rec.outcome}`;
        const seedText = rec.seed !== null && rec.seed !== undefined ? String(rec.seed) : '-';
        return `
          <tr>
            <td>${modeLabel}</td>
            <td>${DIFF_LABELS[rec.difficulty] || rec.difficulty}</td>
            <td class="${outcomeCls}">${outcomeLabel}</td>
            <td>${rec.rounds}</td>
            <td>${escapeHtml(rec.reason || '-')}</td>
            <td>
              <button type="button" class="btn btn-ghost btn-xs btn-copy-seed" data-seed="${escapeHtml(seedText)}">
                ${escapeHtml(seedText)}
              </button>
            </td>
          </tr>
        `;
      }).join('');

      body.innerHTML = `
        <div class="archive-summary-grid">
          <div class="archive-kpi"><strong>${s.totalMatches}</strong><span>总对局数</span></div>
          <div class="archive-kpi"><strong>${s.wins}</strong><span>总胜场</span></div>
          <div class="archive-kpi"><strong>${s.losses}</strong><span>总负场</span></div>
          <div class="archive-kpi"><strong>${fmtWinRate(s.wins, s.losses, s.draws)}</strong><span>综合胜率</span></div>
          <div class="archive-kpi"><strong>${save.campaign.completedLevels.length}/4</strong><span>战役通关</span></div>
        </div>
        <h4 style="margin:4px 0 0;color:#f8e3a3">按模式统计</h4>
        <table class="archive-table">
          <thead><tr><th>模式</th><th>胜</th><th>负</th><th>平</th><th>胜率</th></tr></thead>
          <tbody>${modeRows}</tbody>
        </table>
        <h4 style="margin:4px 0 0;color:#f8e3a3">按 AI 难度统计</h4>
        <table class="archive-table">
          <thead><tr><th>难度</th><th>胜</th><th>负</th><th>平</th><th>胜率</th></tr></thead>
          <tbody>${diffRows}</tbody>
        </table>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px">
          <h4 style="margin:0;color:#f8e3a3">最近 20 局记录（点击种子复制）</h4>
          <button type="button" class="btn btn-ghost btn-xs" id="btnResetArchiveSave">🗑 清空本地存档</button>
        </div>
        <table class="archive-table">
          <thead><tr><th>模式</th><th>难度</th><th>结果</th><th>回合</th><th>原因</th><th>种子</th></tr></thead>
          <tbody>${recentRows || '<tr><td colspan="6" style="color:#94a3b8">暂无历史对局记录。</td></tr>'}</tbody>
        </table>
      `;

      body.querySelectorAll('.btn-copy-seed').forEach((btn) => {
        btn.addEventListener('click', () => {
          const seedVal = btn.dataset.seed;
          if (!seedVal || seedVal === '-') return;
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(seedVal).catch(() => {});
          }
          btn.textContent = '已复制';
          setTimeout(() => { btn.textContent = seedVal; }, 1000);
        });
      });

      body.querySelector('#btnResetArchiveSave')?.addEventListener('click', () => {
        if (!window.confirm('确定清空全部战役进度、战绩与自定义阵容吗？')) return;
        storage.resetSave();
        renderArchiveContent();
        renderTitleScreen();
      });
      return;
    }

    // 自定义阵容 Tab
    const decks = storage ? storage.listCustomDecks() : [];
    const maxDecks = storage ? storage.MAX_CUSTOM_DECKS : 6;
    const deckItemsHtml = decks.map((d) => `
      <div class="deck-item">
        <div>
          <strong style="color:#f8e3a3">${escapeHtml(d.name)}</strong>
          <div style="color:#94a3b8;font-size:11.5px">
            单位：${escapeHtml((d.units || []).join('、'))}${d.spells?.length ? ` · 法术：${escapeHtml(d.spells.join('、'))}` : ''}
          </div>
        </div>
        <div class="demo-entry-row">
          <button type="button" class="btn btn-outline btn-xs btn-load-deck" data-id="${escapeHtml(d.id)}">载入竞技场</button>
          <button type="button" class="btn btn-ghost btn-xs btn-del-deck" data-id="${escapeHtml(d.id)}">删除</button>
        </div>
      </div>
    `).join('');

    body.innerHTML = `
      <div style="font-size:12.5px;color:#cbd5e1">可将当前经典竞技场蓝方阵容保存为自定义方案（最多 ${maxDecks} 套），或一键载入竞技场编队。</div>
      <div class="deck-form-row">
        <input type="text" id="inpDeckName" class="deck-name-input" maxlength="24" placeholder="输入阵容名称（例如：骑盾速推）" />
        <button type="button" class="btn btn-primary btn-sm" id="btnSaveCurrentDeck">💾 保存当前竞技场蓝方阵容</button>
      </div>
      <div id="deckFeedback" style="font-size:12px;color:#fde68a"></div>
      <div class="deck-list">${deckItemsHtml || '<div style="color:#94a3b8;font-size:12px">暂无自定义阵容。</div>'}</div>
    `;

    body.querySelector('#btnSaveCurrentDeck')?.addEventListener('click', () => {
      if (!storage) return;
      const nameVal = body.querySelector('#inpDeckName')?.value?.trim() || '';
      const draft = window.ArenaController?.getCurrentDraft?.('blue') || { units: ['swordsman', 'shieldbearer'], spells: [] };
      const res = storage.saveCustomDeck(nameVal, draft.units, draft.spells);
      const fb = body.querySelector('#deckFeedback');
      if (!res.ok) {
        if (fb) fb.textContent = `⚠️ ${res.reason}`;
        return;
      }
      renderArchiveContent();
    });

    body.querySelectorAll('.btn-load-deck').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = decks.find((item) => item.id === btn.dataset.id);
        if (!d) return;
        closeArchiveModal();
        closeTitleScreen();
        window.SandboxUIController?.switchTopMode?.('arena');
        window.ArenaController?.applyCustomDeck?.('blue', d.units, d.spells);
      });
    });

    body.querySelectorAll('.btn-del-deck').forEach((btn) => {
      btn.addEventListener('click', () => {
        storage.deleteCustomDeck(btn.dataset.id);
        renderArchiveContent();
      });
    });
  }

  function exportMatchJson(summary) {
    if (!summary) return;
    const payload = JSON.stringify({
      exportedAt: new Date().toISOString(),
      game: 'AI异世界 Demo v1.2 (M2)',
      ...summary
    }, null, 2);
    try {
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ai-isekai-report-${summary.mode || 'match'}-${summary.seedLabel || summary.seed || 'unknown'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (_) {
      // Fallback for non-download environments
    }
  }

  function onSandboxMatchFinished(summary, campaignCfg) {
    const storage = getStorage();
    const isCampaign = Boolean(campaignCfg && campaignCfg.id);
    if (storage && (summary.gameMode === 'pve' || isCampaign)) {
      storage.recordMatchResult({
        mode: isCampaign ? 'campaign' : 'sandbox',
        difficulty: summary.difficulty || 'normal',
        playerSide: 'blue',
        winner: summary.winner,
        rounds: summary.rounds,
        seed: summary.seed,
        reason: isCampaign ? `${campaignCfg.title} · ${summary.victoryReason}` : summary.victoryReason
      });
      if (isCampaign && summary.winner === 'blue') {
        storage.markCampaignCleared(campaignCfg.id);
      }
    }
  }

  function onArenaMatchFinished(summary, campaignCfg) {
    shellState.lastArenaSummary = summary;
    shellState.lastArenaCampaign = campaignCfg || null;

    const storage = getStorage();
    const isCampaign = Boolean(campaignCfg && campaignCfg.campaignLevel);
    if (storage && (summary.gameMode === 'pve' || isCampaign)) {
      storage.recordMatchResult({
        mode: isCampaign ? 'campaign' : 'arena',
        difficulty: summary.difficulty || 'normal',
        playerSide: 'blue',
        winner: summary.winner,
        rounds: summary.rounds,
        seed: summary.seed,
        reason: isCampaign ? `${campaignCfg.title} · ${summary.victoryReason}` : summary.victoryReason
      });
      if (isCampaign && summary.winner === 'blue') {
        storage.markCampaignCleared(campaignCfg.campaignLevel);
      }
    }

    const nextBtn = $('btnArenaNextCampaign');
    if (nextBtn) {
      const nextLv = isCampaign && summary.winner === 'blue' && campaignCfg.campaignLevel < 4
        ? getCampaign()?.getLevel(campaignCfg.campaignLevel + 1)
        : null;
      nextBtn.classList.toggle('hidden', !nextLv);
      if (nextLv) {
        nextBtn.textContent = `▶ 挑战第 ${nextLv.id} 关`;
        nextBtn.onclick = () => {
          $('victoryModal')?.classList.add('hidden');
          launchCampaignLevel(nextLv.id);
        };
      }
    }
  }

  function bindShellButtons() {
    $('btnOpenTitle')?.addEventListener('click', openTitleScreen);
    $('btnArenaExportReport')?.addEventListener('click', () => {
      const s = shellState.lastArenaSummary || window.ArenaController?.getLastSummary?.();
      exportMatchJson(s);
    });
    $('btnArenaBackTitle')?.addEventListener('click', () => {
      $('victoryModal')?.classList.add('hidden');
      openTitleScreen();
    });
  }

  function init() {
    ensureShellDom();
    bindShellButtons();
    const skipTitle = /[?&]notitle=1\b/.test(location.search || '');
    if (!skipTitle) {
      openTitleScreen();
    }
  }

  window.DemoShell = {
    openTitleScreen,
    closeTitleScreen,
    launchCampaignLevel,
    openArchiveModal,
    closeArchiveModal,
    exportMatchJson,
    onSandboxMatchFinished,
    onArenaMatchFinished
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
