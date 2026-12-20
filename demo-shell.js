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

  const PASSIVE_DESCS = {
    swordsman: '每回合末若实际参战则基础攻击 +1。',
    shieldbearer: '每次受击最终伤害 -1。',
    mage_apprentice: '施放技能时 1/3 不耗攻速、1/3 正常、1/3 失效（保攻速耗次数）。',
    knight: '己方同格仅剩自身时攻/攻速/移速各 +1，且命中回血 2（溢盾）。',
    flagbearer: '存活时同格其余己方移速 +1，阵亡后保留至本轮末。',
    goblin: '破血后下回合初使目标生命上限 -2、自身 +2（可叠加）。',
    ogre: '回合末可吞食 1 名同场阵亡角色，获其 50% 上限（最多 +10）。',
    wolf: '可搭载 1 名哥布林或萨满合体（骑手攻速降为 2，座狼承伤）。',
    goblin_shaman: '首次参战公开标记敌方目标，目标阵亡下回合初召唤哥布林。',
    jungle_boar: '受击伤害 -1；可搭载至多 2 名非坐骑队友合体（禁躲闪）。'
  };

  const SKILL_DESCS = {
    basic_attack: '100% 攻击力单体伤害。',
    block: '减免本轮下次受击伤害，至多抵消 300% 攻击力。',
    heavy_strike: '300% 攻击力单体高伤。',
    guard: '为己方单体叠加 200% 攻击力的永久护盾。',
    taunt: '先制优先结算，对至多 2 名敌人造成 50% 伤害并强制改向锁定。',
    magic_ball: '200% 伤害并使目标本回合移速 -2。',
    mini_lightning: '下回合初高优先触发 400% 快照伤并使攻速 -2（目标已锁无视隐形）。',
    wind_chaser: '本回合攻击移速更低的敌人时基础攻击 +2。',
    pursuit: '300% 单体斩杀后随机 200% 追击，再斩杀 100% 追击。',
    rally_all: '与单体助阵共用限次；令己方全体下一轮攻速 +1。',
    rally_single: '与全体助阵共用限次；令目标本/下/下下回合各 +1 攻速。',
    command: '令同格另一名有余攻速队友立即在旗手顺位额外行动一次。',
    evade: '下一次受击闪避值提升至 2（骑乘中不可用）。',
    assassinate: '200% 伤害，命中值 2 可穿透「躲闪」。',
    ogre_smash: '300% 攻击力高额单体伤害。',
    bloodthirst: '150% 伤害；若目标已残血则提升至 250%。',
    charge: '下回合自身移速提升至 150%。',
    curse_magic: '200% 伤害，本回合后续每次受击生命上限 -1（至多 4 层叠加）。',
    chaos_magic: '100% 伤害，强迫目标下次行动随机普攻可见友军（含自身）。',
    roast_pork_light: '与重制共用限次；自损 10% 上限生命为队友回 20% 野猪上限生命。',
    roast_pork_heavy: '与轻制共用限次；自损 20% 上限生命为队友回 50% 野猪上限生命。'
  };

  const DIFF_NOTES = {
    easy: '轻松档（推荐新手）：AI 行动更分散、少用高危连招，适合熟悉节奏。',
    normal: '标准档：AI 会主动集中火力并分兵支援，强度较轻松档明显提升。',
    hard: '困难档：AI 会预留守军、保护核心并针对性处理骑乘单位。',
    master: '大师档：AI 具备跨轮预判、先手截断与先锋探格策略，极具挑战。'
  };

  function loadPreferredDiff() {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('ai_isekai_preferred_diff_v1') : null;
      if (['easy', 'normal', 'hard', 'master'].includes(saved)) return saved;
    } catch (_) { /* ignore */ }
    return 'easy';
  }

  function savePreferredDiff(diff) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('ai_isekai_preferred_diff_v1', diff);
    } catch (_) { /* ignore */ }
  }

  const shellState = {
    selectedDiff: loadPreferredDiff(),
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

  function getAssets() {
    return window.GameAssets || null;
  }

  function getAudio() {
    return window.DemoAudio || null;
  }

  function renderIconOrPortrait(key, fallback, size = 'sm') {
    const assets = getAssets();
    if (assets && typeof assets.renderPortraitHtml === 'function') {
      return assets.renderPortraitHtml(key, { size, fallback });
    }
    return escapeHtml(fallback || '⚔');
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
    const isFreshSave = clearedSet.size === 0 && (save.stats.totalMatches || 0) === 0;
    const arenaActive = Boolean(window.ArenaController?.hasActiveBattle?.());
    const arenaScenario = arenaActive ? window.ArenaController?.getActiveScenario?.() : null;
    const sbActive = Boolean(window.SandboxUIController?.hasActiveGame?.());
    const sbCampaign = sbActive ? window.SandboxUIController?.getActiveCampaign?.() : null;
    const hasRealActiveGame = arenaActive || sbActive;
    const resumeLabel = arenaActive
      ? (arenaScenario?.campaignLevel ? `▶ 继续第 ${arenaScenario.campaignLevel} 关` : '▶ 继续当前竞技场')
      : sbActive
        ? (sbCampaign?.id ? `▶ 继续第 ${sbCampaign.id} 关` : '▶ 继续当前沙盘')
        : '';

    const firstUnlockedUnfinished = levels.find((lv) => !clearedSet.has(lv.id) && (lv.id <= unlocked));
    const campaignCtaHtml = firstUnlockedUnfinished
      ? `<button type="button" class="btn btn-primary btn-sm" id="btnTitleStartCampaignPrimary">▶ ${isFreshSave ? '开始第 1 关' : `继续第 ${firstUnlockedUnfinished.id} 关`}</button>`
      : '';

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
              <h1>AI 异世界 <span class="demo-version-pill">DEMO v1.0 正式版</span></h1>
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
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="demo-section-badge">循序解锁 ${clearedSet.size}/4</span>
                ${campaignCtaHtml}
              </div>
            </div>
            <div class="demo-campaign-list">
              ${campaignHtml || '<div class="demo-campaign-sub">战役模块未加载。</div>'}
            </div>
          </section>

          <section class="demo-entry-stack">
            <div class="demo-entry-card ${isFreshSave ? '' : 'primary'}">
              <h3>🗺️ 棋盘沙盘（主推模式）</h3>
              <p>三线大地图、战争迷雾、普通矿场与隐秘废矿、第 15 回合暗夜哨塔与基地攻城。</p>
              <div class="demo-entry-row">
                <div class="demo-diff-pills">${diffPillsHtml}</div>
                <button type="button" class="btn ${isFreshSave ? 'btn-outline' : 'btn-primary'}" id="btnTitleEnterSandbox">开始沙盘</button>
              </div>
              <div class="demo-diff-note">${DIFF_NOTES[shellState.selectedDiff] || ''}</div>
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
                ${hasRealActiveGame ? `<button type="button" class="btn btn-outline btn-sm" id="btnTitleDismiss">${escapeHtml(resumeLabel)}</button>` : ''}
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
        getAudio()?.playSfx?.('click');
        const levelNum = Number(btn.dataset.level);
        launchCampaignLevel(levelNum);
      });
    });

    overlay.querySelectorAll('.demo-diff-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        getAudio()?.playSfx?.('select');
        shellState.selectedDiff = btn.dataset.diff;
        savePreferredDiff(shellState.selectedDiff);
        renderTitleScreen();
      });
    });

    overlay.querySelector('#btnTitleStartCampaignPrimary')?.addEventListener('click', () => {
      getAudio()?.playSfx?.('lock');
      if (firstUnlockedUnfinished) launchCampaignLevel(firstUnlockedUnfinished.id);
    });

    overlay.querySelector('#btnTitleEnterSandbox')?.addEventListener('click', () => {
      if (sbActive && sbCampaign?.id && typeof window.confirm === 'function') {
        const ok = window.confirm(`当前有未完成的「${sbCampaign.title || '教学战役'}」，新开自由沙盘将离开该关卡，确定继续吗？`);
        if (!ok) return;
      }
      getAudio()?.playSfx?.('lock');
      closeTitleScreen();
      window.SandboxUIController?.startNewGame?.({ aiDifficulty: shellState.selectedDiff });
    });

    overlay.querySelector('#btnTitleEnterArena')?.addEventListener('click', () => {
      if (arenaActive && arenaScenario?.campaignLevel) {
        const ok = typeof window.confirm === 'function'
          ? window.confirm(`当前有未完成的「${arenaScenario.title || '教学战役'}」，新开自由竞技场选人将放弃本局，确定继续吗？`)
          : true;
        if (!ok) return;
        window.ArenaController?.resetToDraft?.();
      }
      getAudio()?.playSfx?.('lock');
      closeTitleScreen();
      window.SandboxUIController?.switchTopMode?.('arena');
    });

    overlay.querySelector('#btnTitleOpenArchive')?.addEventListener('click', () => {
      getAudio()?.playSfx?.('click');
      openArchiveModal('codex');
    });

    overlay.querySelector('#btnTitleDismiss')?.addEventListener('click', () => {
      getAudio()?.playSfx?.('click');
      closeTitleScreen();
      if (arenaActive) {
        window.SandboxUIController?.switchTopMode?.('arena');
      } else if (sbActive) {
        window.SandboxUIController?.switchTopMode?.('sandbox');
      }
    });
  }

  function openTitleScreen() {
    renderTitleScreen();
    $('demoTitleScreen')?.classList.remove('hidden');
    getAudio()?.setBgmTheme?.('title');
    updateAudioUi();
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
          const desc = sk.desc || SKILL_DESCS[sk.id] || '无额外效果。';
          return `<li><strong>[${tag}] ${escapeHtml(sk.name)}</strong>：${escapeHtml(desc)}</li>`;
        }).join('');
        const passiveText = u.passive || PASSIVE_DESCS[u.key] || '';
        const passiveLabel = u.passiveName ? `被动「${u.passiveName}」` : '被动';
        return `
          <div class="codex-item">
            <div class="codex-head">
              <span class="codex-title-wrap">${renderIconOrPortrait(u.key, u.avatar, 'md')} ${escapeHtml(u.name)}</span>
              <span>${u.cost} 费</span>
            </div>
            <div class="codex-stats">HP ${u.maxHp} · 攻 ${u.atk} · 攻速 ${u.maxAp} · 移速 ${u.spd} · 闪避 ${u.dodge}</div>
            ${passiveText ? `<div style="color:#fde68a;font-size:11.5px">${escapeHtml(passiveLabel)}：${escapeHtml(passiveText)}</div>` : ''}
            <ul class="codex-skills">${skillsHtml}</ul>
          </div>
        `;
      }).join('');

      const spellsHtml = spellEntries.map((sp) => `
        <div class="codex-item">
          <div class="codex-head">
            <span class="codex-title-wrap">${renderIconOrPortrait(sp.key, sp.avatar, 'md')} ${escapeHtml(sp.name)}</span>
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
        const seedHex = rec.seedLabel
          ? `#${String(rec.seedLabel).replace(/^#/, '').toUpperCase()}`
          : (rec.seed !== null && rec.seed !== undefined && Number.isFinite(Number(rec.seed))
            ? `#${(Number(rec.seed) >>> 0).toString(16).toUpperCase().padStart(6, '0')}`
            : '-');
        const seedText = seedHex;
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
          const fallbackPrompt = () => {
            if (typeof window.prompt === 'function') window.prompt('剪贴板不可用，请手动复制种子：', seedVal);
          };
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(seedVal)
              .then(() => {
                btn.textContent = '已复制';
                setTimeout(() => { btn.textContent = seedVal; }, 1000);
              })
              .catch(fallbackPrompt);
          } else {
            fallbackPrompt();
          }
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
      game: 'AI异世界 Demo v1.0',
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
    getAudio()?.playSfx?.(summary.winner === 'blue' ? 'victory' : 'defeat');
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
        seedLabel: summary.seedLabel,
        reason: isCampaign ? `${campaignCfg.title} · ${summary.victoryReason}` : summary.victoryReason
      });
      if (isCampaign && summary.winner === 'blue') {
        storage.markCampaignCleared(campaignCfg.id);
      }
    }
  }

  function onArenaMatchFinished(summary, campaignCfg) {
    getAudio()?.playSfx?.(summary.winner === 'blue' ? 'victory' : 'defeat');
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
        seedLabel: summary.seedLabel,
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

  function updateAudioUi() {
    const audio = getAudio();
    if (!audio) return;
    const p = audio.getPrefs();
    const sfxPct = Math.round(p.sfxVolume * 100);
    const bgmPct = Math.round(p.bgmVolume * 100);
    const btnPanel = $('btnAudioPanel');
    const btnMute = $('btnAudioMuteToggle');
    const rngSfx = $('rngSfxVol');
    const rngBgm = $('rngBgmVol');
    const lblSfx = $('lblSfxVol');
    const lblBgm = $('lblBgmVol');
    const note = $('audioThemeNote');
    const pillsWrap = $('audioTrackPills');

    if (btnPanel) btnPanel.textContent = p.muted ? '🔇 静音' : '🔊 音效';
    if (btnMute) btnMute.textContent = p.muted ? '🔊 恢复声音' : '🔇 一键静音';
    if (rngSfx) rngSfx.value = String(sfxPct);
    if (rngBgm) rngBgm.value = String(bgmPct);
    if (lblSfx) lblSfx.textContent = `${sfxPct}%`;
    if (lblBgm) lblBgm.textContent = `${bgmPct}%`;
    if (note) {
      const info = p.trackInfo || audio.getTrackInfo?.(p.theme);
      const tLabel = info ? `${info.name}（${info.mood}）` : '待机（点击页面后激活）';
      const modeTag = p.override && p.override !== 'auto' ? ' · 锁定试听' : ' · 自动切换';
      note.textContent = `当前配乐：${tLabel}${info ? modeTag : ''}`;
    }
    if (pillsWrap && Array.isArray(audio.BGM_TRACKS)) {
      const curOverride = p.override || 'auto';
      const shortLabels = {
        title: '序曲',
        explore_day: '白昼',
        skirmish: '交锋',
        night_stealth: '暗夜',
        climax: '决战'
      };
      const items = [
        { key: 'auto', label: '⚡ 自动' },
        ...audio.BGM_TRACKS.map((t) => ({ key: t.key, label: shortLabels[t.key] || t.name }))
      ];
      pillsWrap.innerHTML = items.map((it) => `
        <button type="button" class="audio-track-pill ${curOverride === it.key ? 'active' : ''}" data-track="${it.key}">${it.label}</button>
      `).join('');
      pillsWrap.querySelectorAll('.audio-track-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.unlock?.();
          const key = btn.dataset.track;
          audio.setManualTrackOverride?.(key);
          if (key === 'auto') {
            const activeMode = window.SandboxUIController?.getActiveMode?.();
            const sbGame = window.SandboxUIController?.getGame?.();
            if (activeMode === 'sandbox' && sbGame) {
              audio.syncSandboxTheme?.(sbGame);
            } else {
              audio.setBgmTheme?.('title');
            }
          }
          updateAudioUi();
        });
      });
    }
  }

  function bindShellButtons() {
    $('btnOpenTitle')?.addEventListener('click', () => {
      getAudio()?.playSfx?.('click');
      openTitleScreen();
    });
    $('btnArenaExportReport')?.addEventListener('click', () => {
      getAudio()?.playSfx?.('click');
      const s = shellState.lastArenaSummary || window.ArenaController?.getLastSummary?.();
      exportMatchJson(s);
    });
    $('btnArenaBackTitle')?.addEventListener('click', () => {
      getAudio()?.playSfx?.('click');
      $('victoryModal')?.classList.add('hidden');
      openTitleScreen();
    });

    const pop = $('audioPopover');
    $('btnAudioPanel')?.addEventListener('click', (e) => {
      e.stopPropagation();
      getAudio()?.unlock?.();
      getAudio()?.playSfx?.('click');
      pop?.classList.toggle('hidden');
      updateAudioUi();
    });
    pop?.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', () => pop?.classList.add('hidden'));

    $('btnAudioMuteToggle')?.addEventListener('click', () => {
      getAudio()?.unlock?.();
      getAudio()?.toggleMute?.();
      updateAudioUi();
    });
    $('rngSfxVol')?.addEventListener('input', (e) => {
      getAudio()?.unlock?.();
      getAudio()?.updatePrefs?.({ sfxVolume: Number(e.target.value) / 100 });
      updateAudioUi();
    });
    $('rngBgmVol')?.addEventListener('input', (e) => {
      getAudio()?.unlock?.();
      getAudio()?.updatePrefs?.({ bgmVolume: Number(e.target.value) / 100 });
      updateAudioUi();
    });
    updateAudioUi();
  }

  function init() {
    ensureShellDom();
    bindShellButtons();
    const skipTitle = /[?&]notitle=1\b/.test(location.search || '');
    if (!skipTitle) {
      openTitleScreen();
    } else {
      getAudio()?.setBgmTheme?.('explore_day');
      updateAudioUi();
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
    onArenaMatchFinished,
    updateAudioUi
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
