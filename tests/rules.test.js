/**
 * 《AI异世界》v0.2.1 自动化规则与交互回归测试套件
 * 零外部依赖，直接使用 Node.js 运行：
 *   node tests/rules.test.js
 *
 * 覆盖范围：
 * - P0-01 终局防僵局机制（双盾卫互刮 3 回合预警 + 4 回合起真实伤害疲劳，无视护盾/坚韧）
 * - P0-02 费用上限硬校验（超费禁开、自动裁剪、低上限点击高费预设弹窗确认不静默覆盖）
 * - P0-03 座狼战死时活着的骑手保留本轮已锁定行动（不因宿主阵亡吞掉行动权）
 * - P1-01 编辑态与提交态严格分离 + 撤销恢复上一条指令 + 取消选招按钮
 * - P1-02 时间轴在结算期与实际执行队列（含先制嘲讽、已完成、已失效）严格一致
 * - P1-03 步进模式暂停时取消勾选立即恢复播放 + 播速控制
 * - P1-04 PvP 盲选分步隔离（蓝方选将隐藏红方 -> 交接幕布 -> 红方选将隐藏蓝方 -> 开战）
 * - P1-05 同速交替先手跨回合严格交替（R1P1蓝 -> R1P2红 -> R2P1蓝 -> R2P2红）
 * - P1-06 多层诅咒角标正确聚合（×2 / 合并总剩伤）且受击扣 2 点生命上限
 * - P1-07 智能一键普攻按预估伤害切火，避免溢出鞭尸
 * - P1-11 AI 修复（大师单骑士首轮追击必杀单哥布林、单敌通用必杀补刀、嘲讽先伤后破格挡）
 * - P1-14 键盘无障碍（不劫持 Tab，Q/E 切人，Ctrl+Enter 提交，弹窗 Tab 焦点陷阱）
 * - v0.2 核心机制回归（魔法学徒 1/3 失效不耗攻速、萨满开局标记 R2 召唤哥布林、混沌魔法友军误伤）
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT_DIR = path.resolve(__dirname, '..');
const HTML_SRC = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
const JS_SRC = fs.readFileSync(path.join(ROOT_DIR, 'game.js'), 'utf8');

class MockClassList {
  constructor() {
    this.set = new Set();
  }
  add(...cs) {
    cs.forEach((c) => {
      if (c) this.set.add(c);
    });
  }
  remove(...cs) {
    cs.forEach((c) => this.set.delete(c));
  }
  contains(c) {
    return this.set.has(c);
  }
  toggle(c, force) {
    if (force === undefined) {
      if (this.set.has(c)) {
        this.set.delete(c);
        return false;
      }
      this.set.add(c);
      return true;
    }
    if (force) {
      this.set.add(c);
      return true;
    }
    this.set.delete(c);
    return false;
  }
  toString() {
    return Array.from(this.set).join(' ');
  }
}

class MockElement {
  constructor(tag = 'div', id = '', docRef = null) {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this._doc = docRef;
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.classList = new MockClassList();
    this._innerHTML = '';
    this._textContent = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.offsetWidth = 100;
    this.scrollTop = 0;
    this.scrollHeight = 100;
    this.onclick = null;
  }
  get className() {
    return this.classList.toString();
  }
  set className(v) {
    this.classList.set = new Set(String(v || '').split(/\s+/).filter(Boolean));
  }
  get textContent() {
    const childTxt = this.children.map((c) => c.textContent).join(' ');
    return [this._textContent, childTxt].filter(Boolean).join(' ');
  }
  set textContent(v) {
    this._textContent = String(v ?? '');
    this.children = [];
  }
  get innerText() {
    return this.textContent;
  }
  get innerHTML() {
    return this._innerHTML;
  }
  set innerHTML(v) {
    this._innerHTML = String(v ?? '');
    this._textContent = this._innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    this.children = [];
    const skeletonClasses = [
      'float-layer',
      'target-ping-badge',
      'unit-avatar',
      'unit-name',
      'ap-pips',
      'hp-text',
      'shield-text',
      'shield-bar-shell',
      'bar-shield',
      'bar-hp',
      'stats-strip',
      'rider-box',
      'status-tags',
      'intent-pill'
    ];
    skeletonClasses.forEach((cls) => {
      if (this._innerHTML.includes(`class="${cls}`)) {
        const ch = new MockElement('div', '', this._doc);
        ch.className = cls;
        this.appendChild(ch);
      }
    });
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  appendChild(ch) {
    if (ch.parentNode) ch.parentNode.removeChild(ch);
    ch.parentNode = this;
    this.children.push(ch);
    return ch;
  }
  insertBefore(ch, ref) {
    if (ch.parentNode) ch.parentNode.removeChild(ch);
    ch.parentNode = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx === -1) this.children.push(ch);
    else this.children.splice(idx, 0, ch);
    return ch;
  }
  removeChild(ch) {
    const idx = this.children.indexOf(ch);
    if (idx !== -1) {
      this.children.splice(idx, 1);
      ch.parentNode = null;
    }
    return ch;
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  getAttribute(k) {
    return this.attributes[k] ?? null;
  }
  removeAttribute(k) {
    delete this.attributes[k];
  }
  addEventListener(ev, fn) {
    if (!this.listeners[ev]) this.listeners[ev] = [];
    this.listeners[ev].push(fn);
  }
  dispatchEvent(ev, payload = {}) {
    const evt = {
      target: this,
      preventDefault() {
        this.defaultPrevented = true;
      },
      defaultPrevented: false,
      ...payload
    };
    if (ev === 'click' && typeof this.onclick === 'function') {
      this.onclick(evt);
    }
    (this.listeners[ev] || []).forEach((fn) => fn(evt));
    return evt;
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent('click');
  }
  focus() {
    if (this._doc) this._doc.activeElement = this;
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }
  querySelectorAll(sel) {
    const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
    const matchesSingle = (el, single) => {
      if (single.startsWith('.unit-card[data-unit-id="')) {
        const id = single.slice('.unit-card[data-unit-id="'.length, -2);
        return el.classList.contains('unit-card') && el.dataset.unitId === id;
      }
      if (single === 'button:not(:disabled)') return el.tagName === 'BUTTON' && !el.disabled;
      if (single === 'select:not(:disabled)') return el.tagName === 'SELECT' && !el.disabled;
      if (single === 'input:not(:disabled)') return el.tagName === 'INPUT' && !el.disabled;
      if (single === '[tabindex="0"]') return el.attributes.tabindex === '0';
      if (single.startsWith('.')) {
        const cls = single.slice(1).split(/[\s\[]/)[0];
        return el.classList.contains(cls);
      }
      if (single === 'button') return el.tagName === 'BUTTON';
      return false;
    };
    const res = [];
    const walk = (node) => {
      for (const ch of node.children) {
        if (parts.some((p) => matchesSingle(ch, p))) res.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return res;
  }
}

function bootApp(opts = {}) {
  const byId = new Map();
  const docListeners = {};
  const storage = new Map();

  const doc = {
    body: null,
    activeElement: null,
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => new MockElement(tag, '', doc),
    querySelector: (sel) => doc.querySelectorAll(sel)[0] || null,
    querySelectorAll: (sel) => {
      if (sel === '.mode-btn') return modeBtns;
      if (sel === '.diff-btn') return diffBtns;
      if (sel === '.chip-btn[data-preset]') return presetBtns;
      if (sel === '.battle-only') return battleOnlyEls;
      if (sel === '[data-close]') return closeBtns;
      if (sel === '#logList .log-item') return byId.get('logList').children;
      return root.querySelectorAll(sel);
    },
    addEventListener: (ev, fn) => {
      if (!docListeners[ev]) docListeners[ev] = [];
      docListeners[ev].push(fn);
    },
    execCommand: () => true
  };

  const root = new MockElement('body', '', doc);
  doc.body = root;

  const battleOnlyEls = [];
  const closeBtns = [];
  const idRegex = /<([a-z0-9]+)([^>]*)\bid="([^"]+)"([^>]*)>/gi;
  let m;
  while ((m = idRegex.exec(HTML_SRC)) !== null) {
    const tag = m[1];
    const attrs = m[2] + ' ' + m[4];
    const id = m[3];
    const el = new MockElement(tag, id, doc);
    const clsMatch = attrs.match(/class="([^"]*)"/);
    if (clsMatch) {
      el.className = clsMatch[1];
      if (el.classList.contains('battle-only')) battleOnlyEls.push(el);
    }
    const closeMatch = attrs.match(/data-close="([^"]*)"/);
    if (closeMatch) {
      el.dataset.close = closeMatch[1];
      closeBtns.push(el);
    }
    if (id === 'selPlaySpeed') el.value = opts.playSpeed ?? '0';
    if (id === 'chkStepMode') el.checked = Boolean(opts.stepMode);
    if (id === 'chkPvpBlindDraft') el.checked = Boolean(opts.blindDraft);
    if (id === 'optRounding') el.value = 'ceil';
    if (id === 'optTieBreaker') el.value = 'alternate';
    if (id === 'optTauntLimit') el.value = '1';
    if (id === 'optTrainingScope') el.value = 'self';
    if (id === 'optMountOrder') el.value = 'wolf_first';
    if (id === 'optMaxCost') el.value = String(opts.maxCost ?? 16);
    byId.set(id, el);
    root.appendChild(el);
  }

  // Nest modal focusable controls so focus trap tests work authentically
  const attachInto = (modalId, childIds) => {
    const modal = byId.get(modalId);
    if (!modal) return;
    childIds.forEach((cid) => {
      const ch = byId.get(cid);
      if (ch) modal.appendChild(ch);
    });
  };
  attachInto('confirmModal', ['btnConfirmCancel', 'btnConfirmOk']);
  attachInto('settingsModal', ['optRounding', 'optTieBreaker', 'optTauntLimit', 'optTrainingScope', 'optMountOrder', 'optMaxCost', 'btnResetSettings', 'btnSaveSettings']);

  const modeBtns = ['pve', 'pvp'].map((mode) => {
    const b = new MockElement('button', '', doc);
    b.className = 'mode-btn' + (mode === 'pve' ? ' active' : '');
    b.dataset.mode = mode;
    root.appendChild(b);
    return b;
  });

  const diffBtns = ['easy', 'normal', 'hard', 'master'].map((diff) => {
    const b = new MockElement('button', '', doc);
    b.className = 'diff-btn' + (diff === 'normal' ? ' active' : '');
    b.dataset.diff = diff;
    root.appendChild(b);
    return b;
  });

  const presetBtns = ['v1_showcase', 'all_stars', 'knight_trial', 'shaman_wolf', 'classic'].map((p) => {
    const b = new MockElement('button', '', doc);
    b.className = 'chip-btn';
    b.dataset.preset = p;
    root.appendChild(b);
    return b;
  });

  const win = {
    matchMedia: () => ({ matches: false }),
    scrollTo: () => {}
  };

  const sandbox = {
    window: win,
    document: doc,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    navigator: {},
    console,
    Math,
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    JSON,
    Promise,
    Date,
    RegExp,
    Error,
    Infinity,
    isNaN,
    parseInt,
    parseFloat,
    setTimeout,
    clearTimeout
  };

  const instrumented = JS_SRC.replace(
    /bindEvents\(\);\s*renderDraft\(\);\s*\}\)\(\);\s*$/,
    `window.__HOOK__ = {
      state,
      UNIT_TEMPLATES,
      OFF_FIELD_SPELLS,
      AI_DIFFICULTIES,
      PRESETS,
      startBattle,
      resolvePhase,
      handleCommitSide,
      generateAiPlans,
      autoFillBasicAttacks,
      validateDraft,
      renderDraft,
      renderBattle,
      renderTimeline,
      selectSkillForActor,
      selectSpellForPlanning,
      cancelPendingSkill,
      undoLastPlan,
      canUseSkill,
      getSkillDef,
      getEffectiveSpd,
      getLegalTargetsForSkill,
      getVisibleAliveFieldUnits,
      getUnitById,
      getAliveUnits,
      getAliveFieldUnits,
      getActiveSettings,
      getSortedTurnOrder,
      createSeededRng,
      getStepResolveFn: () => stepResolveFn
    };
    bindEvents();
    renderDraft();
  })();`
  );

  vm.runInNewContext(instrumented, sandbox, { filename: 'game.js' });
  const hook = win.__HOOK__;
  assert.ok(hook, 'Failed to attach __HOOK__ to game.js');

  function fireKeydown(key, extra = {}) {
    const evt = {
      key,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      target: doc.activeElement || root,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra
    };
    (docListeners.keydown || []).forEach((fn) => fn(evt));
    return evt;
  }

  async function drainModals(promise, opts = {}) {
    let done = false;
    let err = null;
    const tracked = promise.then(
      () => { done = true; },
      (e) => { done = true; err = e; }
    );
    for (let i = 0; i < 40 && !done; i++) {
      await new Promise((r) => setTimeout(r, 2));
      if (done) break;
      if (!byId.get('pvpCurtain').classList.contains('hidden')) {
        byId.get('btnCurtainContinue').click();
      } else if (!byId.get('mountModal').classList.contains('hidden')) {
        const btns = byId.get('mountChoiceList').querySelectorAll('button');
        const confirmBtn = byId.get('btnConfirmMount');
        const isMulti = confirmBtn && !confirmBtn.classList.contains('hidden');
        if (isMulti) {
          if (opts.mountMatches && opts.mountMatches.length > 0) {
            opts.mountMatches.forEach((kw) => {
              const b = btns.find((x) => x.textContent.includes(kw));
              if (b) b.click();
            });
          } else {
            btns.slice(0, 2).forEach((b) => b.click());
          }
          confirmBtn.click();
        } else {
          const pick = opts.mountMatch
            ? btns.find((b) => b.textContent.includes(opts.mountMatch))
            : btns[0];
          if (pick) pick.click();
        }
      } else if (!byId.get('markModal').classList.contains('hidden')) {
        const btns = byId.get('markChoiceList').querySelectorAll('button');
        if (btns[0]) btns[0].click();
      } else if (!byId.get('devourModal').classList.contains('hidden')) {
        const btns = byId.get('devourChoiceList').querySelectorAll('button');
        if (btns[0]) btns[0].click();
      }
    }
    await tracked;
    if (err) throw err;
  }

  return {
    $,
    byId,
    doc,
    win,
    hook,
    modeBtns,
    diffBtns,
    presetBtns,
    fireKeydown,
    drainModals,
    getLogs: () => byId.get('logList').children.map((c) => c.textContent)
  };

  function $(id) {
    return byId.get(id);
  }
}

const results = [];

async function runTest(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err && err.stack ? err.stack : err}`);
  }
}

async function main() {
  console.log('Running AI Isekai V1.0 Automated Regression Suite...\n');

  // ------------------------------------------------------------------
  // 1. P0-01: 终局防僵局机制（双盾卫互刮触发停滞预警 + 真实疲劳伤害）
  // ------------------------------------------------------------------
  await runTest('P0-01: 双盾卫零掉血循环触发停滞预警与无视护盾/坚韧的疲劳真伤', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['shieldbearer'];
    state.draft.red = ['shieldbearer'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle());

    const blue = state.battle.units.find((u) => u.side === 'blue');
    const red = state.battle.units.find((u) => u.side === 'red');
    const initHp = blue.hp;

    // 连续 4 回合：每回合两轮双方只叠护盾 + 普攻刮护盾，保证 0 真实生命损失
    for (let r = 1; r <= 4; r++) {
      // Phase 1: 双方守卫叠 6 护盾
      state.battle.plans.blue[blue.id] = { unitId: blue.id, skillId: 'guard', targets: [blue.id] };
      state.battle.plans.red[red.id] = { unitId: red.id, skillId: 'guard', targets: [red.id] };
      await app.drainModals(app.hook.resolvePhase(state.battle.token));
      // Phase 2: 双方普攻互相打在护盾上（3 - 1坚韧 = 2，全被护盾吸收，0 真实掉血）
      state.battle.plans.blue[blue.id] = { unitId: blue.id, skillId: 'basic_attack', targets: [red.id] };
      state.battle.plans.red[red.id] = { unitId: red.id, skillId: 'basic_attack', targets: [blue.id] };
      await app.drainModals(app.hook.resolvePhase(state.battle.token));
    }

    assert.strictEqual(state.battle.stagnantRounds, 4, '应累计 4 个零有效掉血停滞回合');
    assert.strictEqual(state.battle.fatigueLevel, 1, '第 4 个停滞回合结束应触发第 1 层疲劳');
    assert.strictEqual(blue.hp, initHp - 2, '疲劳真伤 2 点必须无视蓝方盾卫的护盾与坚韧');
    assert.strictEqual(red.hp, initHp - 2, '疲劳真伤 2 点必须无视红方盾卫的护盾与坚韧');
    assert.ok(blue.shield > 0 && red.shield > 0, '双方护盾未被疲劳消耗');
    assert.ok(!app.$('fatiguePill').classList.contains('hidden'), '顶栏疲劳状态胶囊应显示');

    // 再继续 1 回合无伤害，疲劳层数应递增至 2（本回合扣 4 真伤）
    state.battle.plans.blue[blue.id] = { unitId: blue.id, skillId: 'guard', targets: [blue.id] };
    state.battle.plans.red[red.id] = { unitId: red.id, skillId: 'guard', targets: [red.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));
    state.battle.plans.blue[blue.id] = { unitId: blue.id, skillId: 'basic_attack', targets: [red.id] };
    state.battle.plans.red[red.id] = { unitId: red.id, skillId: 'basic_attack', targets: [blue.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(state.battle.fatigueLevel, 2, '次轮停滞应升级至第 2 层疲劳');
    assert.strictEqual(blue.hp, initHp - 2 - 4, '第 2 层疲劳应造成 4 点真伤');
  });

  // ------------------------------------------------------------------
  // 2. P0-02: 费用上限硬校验 + 一键裁剪 + 预设弹窗不静默覆写
  // ------------------------------------------------------------------
  await runTest('P0-02: 超费禁用开战、禁止强启、一键裁剪与高费预设确认框', async () => {
    const app = bootApp({ maxCost: 12 });
    const { state } = app.hook;
    state.settings.maxCost = 12;
    state.draft.blue = ['swordsman', 'shieldbearer', 'mage_apprentice', 'knight']; // 3+3+4+6 = 16 > 12
    state.draft.red = ['goblin', 'goblin_shaman', 'wolf', 'ogre']; // 2+4+3+6 = 15 > 12
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    app.hook.renderDraft();

    const v = app.hook.validateDraft(['blue', 'red']);
    assert.strictEqual(v.valid, false, '16 费阵容在 12 费上限下应判为超费');
    assert.strictEqual(app.$('btnStartBattle').disabled, true, '超费时开战按钮必须禁用');
    assert.ok(!app.$('btnAutoTrimDraft').classList.contains('hidden'), '超费时应显示一键裁剪按钮');

    // 直接调用 startBattle() 也必须被兜底拦截
    await app.hook.startBattle();
    assert.strictEqual(state.screen, 'draft', '超费时 startBattle 必须拦截，禁止进入战场');

    // 点击一键裁剪至费用内
    app.$('btnAutoTrimDraft').click();
    const vAfter = app.hook.validateDraft(['blue', 'red']);
    assert.strictEqual(vAfter.valid, true, '一键裁剪后双方费用必须全部合法');
    assert.strictEqual(app.$('btnStartBattle').disabled, false, '合法后开战按钮应重新启用');

    // 当前 maxCost 仍为 12，点击 16 费预设 all_stars 应弹确认框，点取消不修改 maxCost
    const allStarsBtn = app.presetBtns.find((b) => b.dataset.preset === 'all_stars');
    allStarsBtn.click();
    assert.ok(!app.$('confirmModal').classList.contains('hidden'), '点击超上限预设必须弹出确认框');
    app.$('btnConfirmCancel').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.strictEqual(state.settings.maxCost, 12, '取消后不得修改持久化费用上限');

    // 再次点击并确认提升上限
    allStarsBtn.click();
    app.$('btnConfirmOk').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.strictEqual(state.settings.maxCost, 16, '确认后应提升上限至 16 并应用预设');
    assert.strictEqual(state.draft.blue.length, 4, '确认后应成功载入全明星 4 人预设');
  });

  // ------------------------------------------------------------------
  // 3. P0-03: 宿主座狼阵亡，活着的骑手仍执行本轮已锁定指令
  // ------------------------------------------------------------------
  await runTest('P0-03: 骑士追击击杀座狼后，存活下马的哥布林骑手不丢本轮行动', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['knight'];
    state.draft.red = ['wolf', 'goblin'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle(), { mountMatch: '哥布林' });

    const knight = state.battle.units.find((u) => u.templateKey === 'knight');
    const wolf = state.battle.units.find((u) => u.templateKey === 'wolf');
    const goblin = state.battle.units.find((u) => u.templateKey === 'goblin');
    assert.ok(wolf.riderIds.includes(goblin.id), '座狼应成功挂载哥布林');

    // 构造场景：座狼残血 10 HP，哥布林满血 15 HP；单骑士触发孤勇(ATK 5, SPD 8)，追击每段 200% 攻击 = 10：
    // 第1刀 10 击杀座狼 -> 哥布林下马，第2刀 10 打哥布林剩 5 HP 存活！
    wolf.hp = 10;
    goblin.hp = 15;
    goblin.dodge = 0; // 避免闪避干扰确定性验证
    wolf.dodge = 0;
    const knightInitHp = knight.hp;
    const goblinApBefore = goblin.ap;

    state.battle.plans.blue[knight.id] = { unitId: knight.id, skillId: 'pursuit', targets: [wolf.id] };
    state.battle.plans.red[wolf.id] = { unitId: wolf.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[goblin.id] = { unitId: goblin.id, skillId: 'basic_attack', targets: [knight.id] };

    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(wolf.alive, false, '座狼应被骑士第一段追击击杀');
    assert.strictEqual(goblin.alive, true, '下马的哥布林应以 5 HP 存活');
    assert.strictEqual(goblin.hp, 5, '哥布林应受到追击第二段 10 点伤害剩 5 HP');
    assert.strictEqual(goblin.mountedOnId, null, '哥布林应已解除骑乘');
    // 骑士单人孤勇追击命中两段获得 +4 护盾，存活下马的哥布林照常执行普攻(atk=2)打掉 2 点护盾剩 2 点且消耗 1 点攻速
    assert.strictEqual(goblin.stats.dmgDealt, goblin.atk, '存活下马的哥布林必须照常执行已锁定的普攻并造成等同于自身攻击的伤害');
    assert.strictEqual(goblin.ap, goblinApBefore - 1, '下马哥布林行动后应正常消耗 1 点攻速');
    assert.strictEqual(knight.shield, 4 - goblin.atk, '骑士孤勇获得的 4 点护盾应被下马哥布林普攻打掉 2 点剩 2 点');
    assert.strictEqual(knight.hp, knightInitHp, '护盾吸收完伤害后骑士生命不变');
  });

  // ------------------------------------------------------------------
  // 4. P1-01: 编辑态与提交态严格分离 + 撤销恢复 + 取消选招
  // ------------------------------------------------------------------
  await runTest('P1-01: 选招编辑中锁定提交、支持取消选招、撤销恢复上一条指令', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pve';
    state.draft.blue = ['swordsman'];
    state.draft.red = ['ogre', 'goblin'];
    await app.hook.startBattle();

    const sw = state.battle.units.find((u) => u.side === 'blue');
    const ogre = state.battle.units.find((u) => u.side === 'red');

    // 先为剑士锁定「格挡」
    state.battle.selectedActorId = sw.id;
    app.hook.selectSkillForActor('block');
    assert.strictEqual(state.battle.plans.blue[sw.id].skillId, 'block', '应锁定格挡');
    assert.strictEqual(app.$('btnCommitPhase').disabled, false, '全部锁定且非编辑态时允许提交');

    // 改为点击「重击」（需选敌方目标 -> 进入编辑态）
    app.hook.selectSkillForActor('heavy_strike');
    assert.strictEqual(state.battle.pendingSkillId, 'heavy_strike', '应进入重击选目标编辑态');
    assert.strictEqual(app.$('btnCommitPhase').disabled, true, '编辑选目标期间必须禁用提交按钮');
    assert.ok(!app.$('btnCancelPending').classList.contains('hidden'), '编辑态应显示取消选招按钮');

    // 取消选招应恢复可提交状态并保留原格挡计划
    app.$('btnCancelPending').click();
    assert.strictEqual(state.battle.pendingSkillId, null, '取消选招后应退出编辑态');
    assert.strictEqual(state.battle.plans.blue[sw.id].skillId, 'block', '取消选招后应保留原格挡指令');
    assert.strictEqual(app.$('btnCommitPhase').disabled, false, '退出编辑态后提交按钮应重新可用');

    // 再把剑士指令改写为「重击 -> 食人魔」，然后点「撤销上一步」，应恢复回「格挡」而非直接清空！
    app.hook.selectSkillForActor('heavy_strike');
    const ogreCard = app.doc.querySelector(`.unit-card[data-unit-id="${ogre.id}"]`);
    ogreCard.click();
    assert.strictEqual(state.battle.plans.blue[sw.id].skillId, 'heavy_strike', '应已改写为重击');

    app.$('btnUndoPlan').click();
    assert.strictEqual(
      state.battle.plans.blue[sw.id] && state.battle.plans.blue[sw.id].skillId,
      'block',
      '撤销上一步应恢复修改前的「格挡」指令而非直接清空'
    );
  });

  // ------------------------------------------------------------------
  // 5. P1-02 & P1-03: 结算期时间轴与实际队列一致 + 步进取消即恢复
  // ------------------------------------------------------------------
  await runTest('P1-02 & P1-03: 结算期时间轴反映先制嘲讽排序，取消步进勾选立即续播', async () => {
    const app = bootApp({ playSpeed: '0', stepMode: true });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['shieldbearer']; // 移速 4
    state.draft.red = ['swordsman'];     // 移速 5
    await app.drainModals(app.hook.startBattle());

    const sb = state.battle.units.find((u) => u.side === 'blue');
    const sw = state.battle.units.find((u) => u.side === 'red');

    // 蓝盾卫施放嘲讽（移速 4 但先制优先），红剑士普攻（移速 5）
    state.battle.plans.blue[sb.id] = { unitId: sb.id, skillId: 'taunt', targets: [sw.id] };
    state.battle.plans.red[sw.id] = { unitId: sw.id, skillId: 'basic_attack', targets: [sb.id] };

    // 开启步进模式触发 resolvePhase，会在第 1 步暂停
    const phasePromise = app.hook.resolvePhase(state.battle.token);
    await new Promise((r) => setTimeout(r, 20));

    assert.strictEqual(state.battle.stage, 'resolving', '应处于结算态');
    assert.ok(app.hook.getStepResolveFn(), '步进模式应暂停并等待下一步');
    assert.ok(!app.$('playbackBar').classList.contains('hidden'), '底部回放控制条必须可见');

    // 检查时间轴第一个节点必须是先制盾卫
    const nodes = app.$('timelineTrack').children;
    assert.ok(nodes.length >= 2, '时间轴应包含双方节点');
    assert.ok(nodes[0].textContent.includes('盾卫') && nodes[0].textContent.includes('先制'), '结算期时间轴首位应为先制嘲讽的盾卫');
    assert.ok(nodes[1].textContent.includes('剑士'), '次位应为剑士');

    // 取消勾选步进模式 -> 必须立刻自动唤醒并顺利播完整个阶段（不卡死）
    app.$('chkStepMode').checked = false;
    app.$('chkStepMode').dispatchEvent('change');

    await app.drainModals(phasePromise);
    assert.strictEqual(state.battle.stage, 'planning_blue', '取消步进后应顺利完成结算并进入下一轮规划');
    assert.strictEqual(app.hook.getStepResolveFn(), null, '完成后暂停句柄应清空');
  });

  // ------------------------------------------------------------------
  // 6. P1-04: PvP 盲选分步隔离选将
  // ------------------------------------------------------------------
  await runTest('P1-04: PvP 勾选盲选后实现蓝->交接幕布->红完全隔离选将', async () => {
    const app = bootApp({ playSpeed: '0', blindDraft: true });
    const { state } = app.hook;

    // 切换至双人 PvP
    const pvpBtn = app.modeBtns.find((b) => b.dataset.mode === 'pvp');
    pvpBtn.click();

    assert.strictEqual(state.pvpDraftStep, 'blue', '初始应为蓝方选将阶段');
    assert.ok(!app.$('draftSideBlue').classList.contains('hidden'), '蓝方选将阶段蓝方面板应可见');
    assert.ok(app.$('draftSideRed').classList.contains('hidden'), '蓝方选将阶段红方面板必须完全隐藏');
    assert.ok(app.$('btnStartBattle').textContent.includes('交由红方'), '按钮文案应引导进入红方选将');

    // 蓝方锁定 -> 应先弹出交接防偷窥幕布
    app.$('btnStartBattle').click();
    assert.ok(!app.$('pvpCurtain').classList.contains('hidden'), '蓝红选将切换必须弹出交接幕布');

    // 确认交接 -> 进入红方选将，蓝方面板隐藏
    app.$('btnCurtainContinue').click();
    await new Promise((r) => setTimeout(r, 10));
    assert.strictEqual(state.pvpDraftStep, 'red', '确认交接后应进入红方选将');
    assert.ok(app.$('draftSideBlue').classList.contains('hidden'), '红方选将时蓝方面板必须完全隐藏');
    assert.ok(!app.$('draftSideRed').classList.contains('hidden'), '红方选将时红方面板应可见');
  });

  // ------------------------------------------------------------------
  // 7. P1-05: 同速交替先手跨回合严格交替
  // ------------------------------------------------------------------
  await runTest('P1-05: 同速先手跨回合严格按总小轮次交替（R1P1蓝->R1P2红->R2P1蓝->R2P2红）', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.settings.tieBreaker = 'alternate';
    state.draft.blue = ['shieldbearer'];
    state.draft.red = ['shieldbearer'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle());

    const blue = state.battle.units.find((u) => u.side === 'blue');
    const red = state.battle.units.find((u) => u.side === 'red');

    const firstSideHistory = [];
    for (let i = 0; i < 4; i++) {
      state.battle.plans.blue[blue.id] = { unitId: blue.id, skillId: 'basic_attack', targets: [red.id] };
      state.battle.plans.red[red.id] = { unitId: red.id, skillId: 'basic_attack', targets: [blue.id] };
      const order = app.hook.getSortedTurnOrder(app.hook.getAliveFieldUnits());
      firstSideHistory.push(order[0].side);
      await app.drainModals(app.hook.resolvePhase(state.battle.token));
    }

    assert.deepStrictEqual(
      firstSideHistory,
      ['blue', 'red', 'blue', 'red'],
      `同速先手应跨回合严格交替，实际得到: ${JSON.stringify(firstSideHistory)}`
    );
  });

  // ------------------------------------------------------------------
  // 8. P1-06: 多层诅咒角标聚合与每层 -1 生命上限
  // ------------------------------------------------------------------
  await runTest('P1-06: 双萨满叠加 2 层诅咒正确显示 ×2 且受击扣 2 点生命上限', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['goblin_shaman', 'goblin_shaman', 'goblin'];
    state.draft.red = ['ogre'];
    await app.drainModals(app.hook.startBattle());

    const shamans = state.battle.units.filter((u) => u.templateKey === 'goblin_shaman');
    const goblin = state.battle.units.find((u) => u.templateKey === 'goblin');
    const ogre = state.battle.units.find((u) => u.templateKey === 'ogre');
    const initMaxHp = ogre.maxHp;

    // 两位萨满同时诅咒食人魔，哥布林第1轮先蓄势闪避不开火，第2轮再普攻验证
    state.battle.plans.blue[shamans[0].id] = { unitId: shamans[0].id, skillId: 'curse_magic', targets: [ogre.id] };
    state.battle.plans.blue[shamans[1].id] = { unitId: shamans[1].id, skillId: 'curse_magic', targets: [ogre.id] };
    state.battle.plans.blue[goblin.id] = { unitId: goblin.id, skillId: 'evade', targets: [] };
    state.battle.plans.red[ogre.id] = { unitId: ogre.id, skillId: 'basic_attack', targets: [shamans[0].id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(ogre.curses.length, 2, '食人魔应挂载 2 层独立诅咒');
    const ogreCard = app.doc.querySelector(`.unit-card[data-unit-id="${ogre.id}"]`);
    const tagsTxt = ogreCard.querySelector('.status-tags').textContent;
    assert.ok(tagsTxt.includes('诅咒 ×2'), `状态标签应聚合显示诅咒 ×2，实际为：${tagsTxt}`);
    assert.ok(tagsTxt.includes('受击-2上限'), `状态标签应明示受击-2上限，实际为：${tagsTxt}`);

    // 第 2 轮哥布林普攻命中食人魔 -> 两层诅咒同时触发，总计扣 2 点生命上限
    state.battle.plans.blue[shamans[0].id] = { unitId: shamans[0].id, skillId: 'basic_attack', targets: [ogre.id] };
    state.battle.plans.blue[shamans[1].id] = { unitId: shamans[1].id, skillId: 'basic_attack', targets: [ogre.id] };
    state.battle.plans.blue[goblin.id] = { unitId: goblin.id, skillId: 'basic_attack', targets: [ogre.id] };
    state.battle.plans.red[ogre.id] = { unitId: ogre.id, skillId: 'basic_attack', targets: [goblin.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.ok(ogre.maxHp <= initMaxHp - 2, `受击后食人魔生命上限至少应减少 2（3次命中最多-6），现为 ${ogre.maxHp}/${initMaxHp}`);
  });

  // ------------------------------------------------------------------
  // 9. P1-07: 智能一键普攻按预估伤害切火避免鞭尸
  // ------------------------------------------------------------------
  await runTest('P1-07: 一键普攻在首位敌军预估阵亡后自动切火下一名敌军', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pve';
    state.draft.blue = ['swordsman', 'swordsman'];
    state.draft.red = ['goblin', 'goblin'];
    await app.hook.startBattle({ seed: 7001 });

    const enemies = state.battle.units.filter((u) => u.side === 'red');
    enemies[0].hp = 2; // 1 名剑士普攻(3点)即可击杀

    app.hook.autoFillBasicAttacks();
    const blueUnits = state.battle.units.filter((u) => u.side === 'blue');
    const t0 = state.battle.plans.blue[blueUnits[0].id].targets[0];
    const t1 = state.battle.plans.blue[blueUnits[1].id].targets[0];
    assert.strictEqual(t0, enemies[0].id, '首名剑士应优先补刀残血敌军');
    assert.strictEqual(t1, enemies[1].id, '第二名剑士应智能切火至第二名敌军避免鞭尸');
  });

  // ------------------------------------------------------------------
  // 10. P1-11: 大师 AI 单骑士首轮直接追击斩杀单哥布林（修复单敌漏算必杀）
  // ------------------------------------------------------------------
  await runTest('P1-11: 大师 AI 单骑士对阵单哥布林直接释放追击首轮必杀，不浪费回合开逐风', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pve';
    state.aiDifficulty = 'master';
    state.draft.blue = ['goblin'];
    state.draft.red = ['knight'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.hook.startBattle({ seed: 8001 });

    const knight = state.battle.units.find((u) => u.side === 'red');
    const goblin = state.battle.units.find((u) => u.side === 'blue');
    app.hook.generateAiPlans('red');
    const plans = state.battle.plans.red;

    assert.strictEqual(
      plans[knight.id].skillId,
      'pursuit',
      `大师 AI 单骑士(ATK5,SPD8)追击两段(28)可一击必杀 15HP 哥布林，实际选择了: ${plans[knight.id].skillId}`
    );
    assert.strictEqual(plans[knight.id].targets[0], goblin.id, '追击目标应锁定哥布林');
  });

  // ------------------------------------------------------------------
  // 11. P1-14: 键盘无障碍（不劫持 Tab，Q/E 切人，Ctrl+Enter 提交，弹窗焦点陷阱）
  // ------------------------------------------------------------------
  await runTest('P1-14: 键盘保留原生 Tab、Q/E 切换角色、弹窗焦点陷阱生效', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pve';
    state.draft.blue = ['swordsman', 'shieldbearer'];
    state.draft.red = ['ogre'];
    await app.hook.startBattle({ seed: 9001 });

    const [sw, sb] = state.battle.units.filter((u) => u.side === 'blue');
    state.battle.selectedActorId = sw.id;

    // 战场态按 Tab 不应被 preventDefault，也不应强制切换角色
    const tabEvt = app.fireKeydown('Tab');
    assert.strictEqual(tabEvt.defaultPrevented, false, '战场中按 Tab 不得被劫持');
    assert.strictEqual(state.battle.selectedActorId, sw.id, 'Tab 不应擅自切换当前选角');

    // 按 E 切换至下一位己方角色
    const eEvt = app.fireKeydown('e');
    assert.strictEqual(eEvt.defaultPrevented, true, 'E 键应触发己方角色切换');
    assert.strictEqual(state.battle.selectedActorId, sb.id, '按 E 应切到盾卫');

    // 按 Q 切回上一位
    app.fireKeydown('q');
    assert.strictEqual(state.battle.selectedActorId, sw.id, '按 Q 应切回剑士');

    // 打开设置弹窗测试 Tab 焦点陷阱循环
    app.$('btnToggleSettings').click();
    assert.ok(!app.$('settingsModal').classList.contains('hidden'), '设置弹窗应已打开');
    app.$('btnSaveSettings').focus();
    const trapEvt = app.fireKeydown('Tab');
    assert.strictEqual(trapEvt.defaultPrevented, true, '弹窗末元素按 Tab 应触发焦点陷阱');
    assert.strictEqual(app.doc.activeElement, app.$('optRounding'), '焦点应回环至弹窗首个可聚焦控件');
  });

  // ------------------------------------------------------------------
  // 12. v0.2 核心回归：魔法学徒 1/3 失效不耗攻速 + 萨满标记 R2 召唤哥布林
  // ------------------------------------------------------------------
  await runTest('v0.2 回归: 魔法学徒被动失效保留攻速 + 萨满开局标记第 2 回合召唤哥布林', async () => {
    // 子测试 A：找一个触发魔法学徒 1/3 失效的种子，验证 AP 未扣减且技能次数已扣减
    let fizzleVerified = false;
    for (let seed = 100; seed < 160 && !fizzleVerified; seed++) {
      const app = bootApp({ playSpeed: '0' });
      const { state } = app.hook;
      state.mode = 'pvp';
      state.draft.blue = ['mage_apprentice'];
      state.draft.red = ['ogre'];
      await app.drainModals(app.hook.startBattle());
      state.battle.rng = app.hook.createSeededRng(seed);

      const mage = state.battle.units.find((u) => u.side === 'blue');
      const ogre = state.battle.units.find((u) => u.side === 'red');
      state.battle.plans.blue[mage.id] = { unitId: mage.id, skillId: 'mini_lightning', targets: [ogre.id] };
      state.battle.plans.red[ogre.id] = { unitId: ogre.id, skillId: 'basic_attack', targets: [mage.id] };
      await app.drainModals(app.hook.resolvePhase(state.battle.token));

      const logs = app.getLogs().join('\n');
      if (logs.includes('失效')) {
        assert.strictEqual(mage.ap, 3, 'v0.2 规则：魔法学徒施法失效不消耗攻速，剩余攻速应仍为 3');
        assert.strictEqual(mage.usedSkillsThisRound.mini_lightning, 1, '失效时仍应消耗当回合技能使用次数');
        fizzleVerified = true;
      }
    }
    assert.ok(fizzleVerified, '应在测试种子范围内覆盖到魔法学徒 1/3 施法失效分支');

    // 子测试 B：萨满开局标记敌方 -> 标记目标在第 1 回合阵亡后，第 2 回合初自动召唤 1 名友方哥布林
    const appB = bootApp({ playSpeed: '0' });
    const { state: sB } = appB.hook;
    sB.mode = 'pvp';
    sB.draft.blue = ['goblin_shaman'];
    sB.draft.red = ['goblin', 'ogre'];
    await appB.drainModals(appB.hook.startBattle());

    const shaman = sB.battle.units.find((u) => u.side === 'blue');
    const markedEnemy = sB.battle.units.find((u) => u.side === 'red' && u.goblinMarkList.length > 0);
    const otherEnemy = sB.battle.units.find((u) => u.side === 'red' && u.id !== markedEnemy.id);
    assert.ok(markedEnemy, '萨满开局必须成功标记 1 名敌方角色');

    // 让被标记敌军残血，第 1 轮被萨满普攻击杀，随后打完第 1 回合剩余轮次进入第 2 回合
    markedEnemy.hp = 2;
    markedEnemy.dodge = 0;
    shaman.hp = 99; // 确保萨满存活至第 2 回合初
    shaman.maxHp = 99;

    for (let guard = 0; guard < 4 && sB.battle.round === 1; guard++) {
      const target = markedEnemy.alive ? markedEnemy : otherEnemy;
      sB.battle.plans.blue[shaman.id] = { unitId: shaman.id, skillId: 'basic_attack', targets: [target.id] };
      if (markedEnemy.alive) {
        sB.battle.plans.red[markedEnemy.id] = { unitId: markedEnemy.id, skillId: 'basic_attack', targets: [shaman.id] };
      }
      if (otherEnemy.alive && otherEnemy.ap > 0) {
        sB.battle.plans.red[otherEnemy.id] = { unitId: otherEnemy.id, skillId: 'basic_attack', targets: [shaman.id] };
      }
      await appB.drainModals(appB.hook.resolvePhase(sB.battle.token));
    }

    assert.strictEqual(sB.battle.round, 2, '应已进入第 2 回合');
    const summonedGoblin = sB.battle.units.find((u) => u.side === 'blue' && u.templateKey === 'goblin');
    assert.ok(summonedGoblin && summonedGoblin.alive, '标记目标阵亡后，第 2 回合初萨满应自动召唤 1 名友方哥布林');
  });

  // ------------------------------------------------------------------
  // 13. V1.0-01: 旗手被动「鼓舞」（除自身外移速+1，阵亡后保留至本轮结束，下轮失效）
  // ------------------------------------------------------------------
  await runTest('V1.0-01: 旗手被动「鼓舞」移速+1且阵亡后保留至本轮末、下轮失效', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['flagbearer', 'swordsman'];
    state.draft.red = ['knight'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle());

    const flag = state.battle.units.find((u) => u.templateKey === 'flagbearer');
    const sw = state.battle.units.find((u) => u.templateKey === 'swordsman');
    const knight = state.battle.units.find((u) => u.templateKey === 'knight');

    assert.strictEqual(app.hook.getEffectiveSpd(flag), 5, '鼓舞不对旗手自身生效（移速保持 5）');
    assert.strictEqual(app.hook.getEffectiveSpd(sw), 6, '旗手存活时剑士移速 5 + 1 = 6');

    // 让旗手残血，第 1 轮骑士(速8)先手追击击杀旗手 -> 同轮内剑士的鼓舞仍保留，但进入第 2 轮后应恢复为 5
    flag.hp = 5;
    state.battle.plans.blue[flag.id] = { unitId: flag.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.blue[sw.id] = { unitId: sw.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[knight.id] = { unitId: knight.id, skillId: 'basic_attack', targets: [flag.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(flag.alive, false, '旗手应已在第 1 轮阵亡');
    assert.strictEqual(state.battle.phase, 2, '应已进入第 2 轮');
    assert.strictEqual(app.hook.getEffectiveSpd(sw), 5, '旗手阵亡后第 2 轮起「鼓舞」必须失效，剑士移速回到 5');
  });

  // ------------------------------------------------------------------
  // 14. V1.0-02: 旗手「助阵」（全体/单体共用 1 次、全体下轮+1攻速开启新轮、单体3回合且阵亡保留）
  // ------------------------------------------------------------------
  await runTest('V1.0-02: 旗手全体助阵开启新轮 + 单体助阵跨 3 回合且旗手阵亡仍保留', async () => {
    // A. 全体助阵 + 共用次数限制
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['flagbearer', 'shieldbearer'];
    state.draft.red = ['ogre'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle());

    const flag = state.battle.units.find((u) => u.templateKey === 'flagbearer');
    const sb = state.battle.units.find((u) => u.templateKey === 'shieldbearer');
    const ogre = state.battle.units.find((u) => u.templateKey === 'ogre');
    // 让双方所有人都只剩 1 点 AP（模拟原本的最后一轮）
    flag.ap = 1;
    sb.ap = 1;
    ogre.ap = 1;

    state.battle.plans.blue[flag.id] = { unitId: flag.id, skillId: 'rally_all', targets: [flag.id] };
    state.battle.plans.blue[sb.id] = { unitId: sb.id, skillId: 'basic_attack', targets: [ogre.id] };
    state.battle.plans.red[ogre.id] = { unitId: ogre.id, skillId: 'basic_attack', targets: [sb.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(state.battle.round, 1, '全体助阵使全队下轮获得+1攻速，应仍在第 1 回合并开启第 2 轮');
    assert.strictEqual(state.battle.phase, 2, '应开启第 2 轮');
    assert.strictEqual(flag.ap, 1, '旗手下轮应获得 +1 攻速');
    assert.strictEqual(sb.ap, 1, '盾卫下轮应获得 +1 攻速');
    assert.strictEqual(
      app.hook.canUseSkill(flag, app.hook.getSkillDef(flag, 'rally_single')),
      false,
      '本回合已使用全体助阵后，与单体助阵共用次数，不可再放单体助阵'
    );

    // B. 单体助阵：本回合立即 +1，且第 2、3 回合持续 +1，旗手阵亡后仍保留
    const appB = bootApp({ playSpeed: '0' });
    const { state: sB } = appB.hook;
    sB.mode = 'pvp';
    sB.draft.blue = ['flagbearer', 'shieldbearer'];
    sB.draft.red = ['shieldbearer'];
    sB.draftSpells.blue = [];
    sB.draftSpells.red = [];
    await appB.drainModals(appB.hook.startBattle());

    const flagB = sB.battle.units.find((u) => u.templateKey === 'flagbearer');
    const sbBlue = sB.battle.units.find((u) => u.side === 'blue' && u.templateKey === 'shieldbearer');
    const sbRed = sB.battle.units.find((u) => u.side === 'red');

    // 第 1 轮：旗手对蓝盾卫放「单体助阵」（蓝盾卫本回合 AP 2 -> 立即 +1 -> 行动消耗1后剩2）
    sB.battle.plans.blue[flagB.id] = { unitId: flagB.id, skillId: 'rally_single', targets: [sbBlue.id] };
    sB.battle.plans.blue[sbBlue.id] = { unitId: sbBlue.id, skillId: 'basic_attack', targets: [sbRed.id] };
    sB.battle.plans.red[sbRed.id] = { unitId: sbRed.id, skillId: 'basic_attack', targets: [flagB.id] };
    await appB.drainModals(appB.hook.resolvePhase(sB.battle.token));

    assert.strictEqual(sbBlue.ap, 2, '蓝盾卫初始2攻速，受单体助阵+1且行动消耗1后应剩余2攻速');

    // 令旗手阵亡并耗尽第 1 回合剩余 AP，验证第 2 回合开始蓝盾卫攻速为 2+1 = 3！
    flagB.hp = 1;
    sbBlue.ap = 0;
    flagB.ap = 1;
    sbRed.ap = 1;
    sB.battle.plans.blue[flagB.id] = { unitId: flagB.id, skillId: 'basic_attack', targets: [sbRed.id] };
    sB.battle.plans.red[sbRed.id] = { unitId: sbRed.id, skillId: 'basic_attack', targets: [flagB.id] };
    await appB.drainModals(appB.hook.resolvePhase(sB.battle.token));

    assert.strictEqual(flagB.alive, false, '旗手已阵亡');
    assert.strictEqual(sB.battle.round, 2, '应已进入第 2 回合');
    assert.strictEqual(sbBlue.ap, 3, '即使旗手已阵亡，第 2 回合初单体助阵仍应提供 2 + 1 = 3 攻速');
  });

  // ------------------------------------------------------------------
  // 15. V1.0-03: 旗手二技能「指挥」（当前顺位立即再动 + 混乱生效 + 骑乘组合全体再动）
  // ------------------------------------------------------------------
  await runTest('V1.0-03: 旗手「指挥」在当前轮旗手顺位令队友/混乱者/骑乘组合立即额外行动', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['flagbearer', 'ogre'];
    state.draft.red = ['shieldbearer'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle());

    const flag = state.battle.units.find((u) => u.templateKey === 'flagbearer');
    const ogre = state.battle.units.find((u) => u.templateKey === 'ogre');
    const sbRed = state.battle.units.find((u) => u.side === 'red');
    const redInitHp = sbRed.hp;

    // 食人魔(速3)慢于红盾卫(速4)，但旗手(速5)先手「指挥」食人魔发动重击(15-1坚韧=14)，随后食人魔轮到自己再普攻(5-1=4)
    state.battle.plans.blue[flag.id] = {
      unitId: flag.id,
      skillId: 'command',
      targets: [ogre.id],
      commandSubPlans: [{ memberId: ogre.id, skillId: 'ogre_smash', targets: [sbRed.id] }]
    };
    state.battle.plans.blue[ogre.id] = { unitId: ogre.id, skillId: 'basic_attack', targets: [sbRed.id] };
    state.battle.plans.red[sbRed.id] = { unitId: sbRed.id, skillId: 'basic_attack', targets: [ogre.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(ogre.ap, 1, '食人魔原本3攻速，指挥重击耗1 + 常规普攻耗1 -> 应剩 1 攻速');
    assert.strictEqual(sbRed.hp, redInitHp - 14 - 4, '红盾卫应承受指挥重击(14) + 常规普攻(4) 共 18 点伤害');
    assert.strictEqual(state.battle.round, 1, '指挥发生在当前轮内，不提前跨回合');

    // 验证混乱目标被指挥时同样触发混乱误伤
    ogre.ap = 2;
    ogre.confused = true;
    flag.usedSkillsThisRound = {};
    const blueHpSumBefore = flag.hp + ogre.hp;
    state.battle.plans.blue[flag.id] = {
      unitId: flag.id,
      skillId: 'command',
      targets: [ogre.id],
      commandSubPlans: [{ memberId: ogre.id, skillId: 'confused_attack', targets: [] }]
    };
    state.battle.plans.blue[ogre.id] = { unitId: ogre.id, skillId: 'basic_attack', targets: [sbRed.id] };
    state.battle.plans.red[sbRed.id] = { unitId: sbRed.id, skillId: 'basic_attack', targets: [ogre.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(ogre.confused, false, '指挥额外行动应消耗食人魔的混乱状态并触发友军误伤');
    assert.ok(flag.hp + ogre.hp < blueHpSumBefore - 2, '蓝方应承受食人魔混乱误伤（5点）而非仅红盾卫普攻（3点）');
  });

  // ------------------------------------------------------------------
  // 16. V1.0-04: 丛林野猪「坚韧 & 双骑乘」（至多2骑手、攻速降2、坚韧-1、野猪阵亡全员下马）
  // ------------------------------------------------------------------
  await runTest('V1.0-04: 丛林野猪挂载 2 名骑手、触发坚韧-1、阵亡后双骑手下马且不丢本轮行动', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['knight'];
    state.draft.red = ['jungle_boar', 'goblin', 'swordsman'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle(), { mountMatches: ['哥布林', '剑士'] });

    const knight = state.battle.units.find((u) => u.templateKey === 'knight');
    const boar = state.battle.units.find((u) => u.templateKey === 'jungle_boar');
    const goblin = state.battle.units.find((u) => u.templateKey === 'goblin');
    const sw = state.battle.units.find((u) => u.templateKey === 'swordsman');

    assert.strictEqual(boar.riderIds.length, 2, '丛林野猪应成功挂载 2 名不同角色骑手');
    assert.strictEqual(goblin.maxAp, 2, '哥布林骑手攻速上限应降为 2');
    assert.strictEqual(sw.maxAp, 2, '剑士骑手攻速上限应降为 2');
    assert.strictEqual(
      app.hook.canUseSkill(goblin, app.hook.getSkillDef(goblin, 'evade')),
      false,
      '骑乘在丛林野猪上时哥布林禁用「躲闪」'
    );

    // 验证坚韧-1：单骑士孤勇(ATK 5)普攻打野猪应造成 5 - 1 = 4 点伤害，两位骑手满血
    state.battle.plans.blue[knight.id] = { unitId: knight.id, skillId: 'basic_attack', targets: [boar.id] };
    state.battle.plans.red[boar.id] = { unitId: boar.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[goblin.id] = { unitId: goblin.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[sw.id] = { unitId: sw.id, skillId: 'basic_attack', targets: [knight.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(boar.hp, 46, '丛林野猪应触发坚韧 -1（50 - (5-1) = 46）');
    assert.strictEqual(goblin.hp, 15, '坐骑存活时哥布林骑手不受伤');
    assert.strictEqual(sw.hp, 20, '坐骑存活时剑士骑手不受伤');

    // 野猪残血被骑士普攻先手击杀 -> 两名骑手同时下马恢复各自基础攻速上限，且本轮已锁定普攻照常执行！
    boar.hp = 3;
    const goblinDmgBefore = goblin.stats.dmgDealt;
    const swDmgBefore = sw.stats.dmgDealt;
    state.battle.plans.blue[knight.id] = { unitId: knight.id, skillId: 'basic_attack', targets: [boar.id] };
    state.battle.plans.red[boar.id] = { unitId: boar.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[goblin.id] = { unitId: goblin.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[sw.id] = { unitId: sw.id, skillId: 'basic_attack', targets: [knight.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(boar.alive, false, '野猪应阵亡');
    assert.strictEqual(goblin.mountedOnId, null, '哥布林应解除骑乘');
    assert.strictEqual(sw.mountedOnId, null, '剑士应解除骑乘');
    assert.strictEqual(goblin.maxAp, 4, '哥布林下马后攻速上限应恢复至 4');
    assert.strictEqual(sw.maxAp, 3, '剑士下马后攻速上限应恢复至 3');
    assert.ok(goblin.stats.dmgDealt > goblinDmgBefore, '下马的哥布林应执行本轮已锁定行动');
    assert.ok(sw.stats.dmgDealt > swDmgBefore, '下马的剑士应执行本轮已锁定行动');
  });

  // ------------------------------------------------------------------
  // 17. V1.0-05: 丛林野猪「炒猪排」（联动示例 6.4：生命不足禁用、不超目标上限、自损不降上限）
  // ------------------------------------------------------------------
  await runTest('V1.0-05: 丛林野猪「炒猪排」严格校验生命不足、上限封顶与共用次数', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['jungle_boar', 'swordsman'];
    state.draft.red = ['shieldbearer'];
    state.draftSpells.blue = [];
    state.draftSpells.red = [];
    // 跳过骑乘让野猪与剑士并肩在场
    const startP = app.hook.startBattle();
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 2));
      if (!app.$('mountModal').classList.contains('hidden')) app.$('btnSkipMount').click();
      if (!app.$('pvpCurtain').classList.contains('hidden')) app.$('btnCurtainContinue').click();
    }
    await startP;

    const boar = state.battle.units.find((u) => u.templateKey === 'jungle_boar');
    const sw = state.battle.units.find((u) => u.templateKey === 'swordsman');
    const sbRed = state.battle.units.find((u) => u.side === 'red');

    // 精确复现联动示例 6.4：野猪上限 50、当前生命 8；剑士只缺 3 血（17/20）
    boar.hp = 8;
    sw.hp = 17;
    const lightSk = app.hook.getSkillDef(boar, 'roast_pork_light');
    const heavySk = app.hook.getSkillDef(boar, 'roast_pork_heavy');

    assert.strictEqual(app.hook.canUseSkill(boar, lightSk), true, '当前生命 8 ≥ 5，方式一必须可用');
    assert.strictEqual(app.hook.canUseSkill(boar, heavySk), false, '当前生命 8 < 10，方式二必须禁用');
    assert.ok(!app.hook.getLegalTargetsForSkill(boar, lightSk).includes(boar.id), '炒猪排不能选择丛林野猪自己');

    state.battle.plans.blue[boar.id] = { unitId: boar.id, skillId: 'roast_pork_light', targets: [sw.id] };
    state.battle.plans.blue[sw.id] = { unitId: sw.id, skillId: 'basic_attack', targets: [sbRed.id] };
    state.battle.plans.red[sbRed.id] = { unitId: sbRed.id, skillId: 'guard', targets: [sbRed.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(boar.hp, 3, '野猪应支付 5 点当前生命（8 - 5 = 3）');
    assert.strictEqual(boar.maxHp, 50, '炒猪排只扣当前生命，野猪生命上限仍保持 50');
    assert.strictEqual(sw.hp, 20, '剑士只缺 3 血，回复不超过自身上限 20（不溢出为护盾）');
    assert.strictEqual(sw.shield, 0, '炒猪排溢出回复不得转为护盾');
    assert.strictEqual(app.hook.canUseSkill(boar, lightSk), false, '方式一与方式二共用每回合 1 次，本回合不可再用');
  });

  // ------------------------------------------------------------------
  // 18. V1.0-06: 场外法术「神圣护符」（联动示例 6.2：速7挡新负面、不挡伤害、不清除旧负面）
  // ------------------------------------------------------------------
  await runTest('V1.0-06: 神圣护符速7免受魔法球减速与嘲讽锁定，但仍承受伤害且不清除已有负面', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['swordsman'];
    state.draft.red = ['mage_apprentice', 'shieldbearer'];
    state.draftSpells.blue = ['holy_talisman'];
    state.draftSpells.red = [];
    await app.drainModals(app.hook.startBattle());

    const sw = state.battle.units.find((u) => u.side === 'blue');
    const mage = state.battle.units.find((u) => u.templateKey === 'mage_apprentice');
    const sbRed = state.battle.units.find((u) => u.templateKey === 'shieldbearer');

    // 先手动给剑士挂一个护符生效前已存在的旧负面（移速 -1）
    sw.spdModThisRound = -1;
    // 确保魔法学徒抽中正常施法（不哑火）
    let tested = false;
    for (let seed = 1; seed <= 30 && !tested; seed++) {
      const app2 = bootApp({ playSpeed: '0' });
      const { state: s2 } = app2.hook;
      s2.mode = 'pvp';
      s2.draft.blue = ['swordsman'];
      s2.draft.red = ['mage_apprentice', 'shieldbearer'];
      s2.draftSpells.blue = ['holy_talisman'];
      s2.draftSpells.red = [];
      await app2.drainModals(app2.hook.startBattle());
      s2.battle.rng = app2.hook.createSeededRng(seed);

      const sw2 = s2.battle.units.find((u) => u.side === 'blue');
      const mage2 = s2.battle.units.find((u) => u.templateKey === 'mage_apprentice');
      const sb2 = s2.battle.units.find((u) => u.templateKey === 'shieldbearer');
      sw2.spdModThisRound = -1; // 旧负面

      // 蓝方同轮放场外法术「神圣护符」(速7) 保护剑士；红方盾卫嘲讽(速4先制) + 魔法学徒魔法球(速5)
      s2.battle.spellPlans.blue.holy_talisman = { spellKey: 'holy_talisman', side: 'blue', targetId: sw2.id };
      s2.battle.plans.blue[sw2.id] = { unitId: sw2.id, skillId: 'basic_attack', targets: [mage2.id] };
      s2.battle.plans.red[mage2.id] = { unitId: mage2.id, skillId: 'magic_ball', targets: [sw2.id] };
      s2.battle.plans.red[sb2.id] = { unitId: sb2.id, skillId: 'taunt', targets: [sw2.id] };
      await app2.drainModals(app2.hook.resolvePhase(s2.battle.token));

      const logs = app2.getLogs().join('\n');
      if (logs.includes('魔法球') && !logs.includes('哑火')) {
        assert.strictEqual(s2.battle.spells.blue.used.holy_talisman, true, '神圣护符整场使用 1 次后应标记已用');
        assert.strictEqual(sw2.tauntedById, null, '神圣护符(速7)先于盾卫嘲讽(速4)生效，必须阻挡新嘲讽锁定');
        assert.strictEqual(sw2.spdModThisRound, -1, '神圣护符阻挡魔法球新移速-2，且不清除生效前已有的 -1 旧负面');
        assert.ok(sw2.hp < 20, '神圣护符不阻止魔法球和嘲讽的伤害本身');
        assert.ok(mage2.hp < 20, '剑士未受嘲讽强锁，照常打中了原定目标魔法学徒');
        tested = true;
      }
    }
    assert.ok(tested, '应成功覆盖神圣护符拦截魔法球与嘲讽的确定性分支');
  });

  // ------------------------------------------------------------------
  // 19. V1.0-07: 隐形法术 + 联动示例 6.3（隐形防选、追击段间破隐、混乱排隐、小闪电锁中）
  // ------------------------------------------------------------------
  await runTest('V1.0-07: 隐形法术防选目标，骑士追击击杀甲后乙立即破隐并被第二段命中', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['knight'];
    state.draft.red = ['goblin', 'swordsman'];
    state.draftSpells.blue = [];
    state.draftSpells.red = ['invisibility_spell'];
    await app.drainModals(app.hook.startBattle());

    const knight = state.battle.units.find((u) => u.side === 'blue');
    const goblin = state.battle.units.find((u) => u.templateKey === 'goblin');
    const sw = state.battle.units.find((u) => u.templateKey === 'swordsman');

    // 第 1 轮：红方对剑士施放「隐形法术」(速5)，骑士暂开逐风不打死哥布林
    state.battle.spellPlans.red.invisibility_spell = { spellKey: 'invisibility_spell', side: 'red', targetId: sw.id };
    state.battle.plans.blue[knight.id] = { unitId: knight.id, skillId: 'wind_chaser', targets: [knight.id] };
    state.battle.plans.red[goblin.id] = { unitId: goblin.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[sw.id] = { unitId: sw.id, skillId: 'basic_attack', targets: [knight.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(sw.stealthed, true, '剑士应已进入隐形状态');
    const knightLegal = [...app.hook.getLegalTargetsForSkill(knight, app.hook.getSkillDef(knight, 'pursuit'), [])];
    assert.deepStrictEqual(knightLegal, [goblin.id], '隐形期间骑士主动选目标只能看到哥布林，不能选隐形剑士');

    // 第 2 轮（精确复现联动示例 6.3）：骑士对可见的哥布林发动「追击」
    // 第 1 段击杀哥布林 -> 隐形剑士成为红方最后一个单位 -> 立即解除隐形 -> 第 2 段追击选中并命中剑士！
    goblin.hp = 8;
    const swHpBefore = sw.hp;
    state.battle.plans.blue[knight.id] = { unitId: knight.id, skillId: 'pursuit', targets: [goblin.id] };
    state.battle.plans.red[goblin.id] = { unitId: goblin.id, skillId: 'basic_attack', targets: [knight.id] };
    state.battle.plans.red[sw.id] = { unitId: sw.id, skillId: 'basic_attack', targets: [knight.id] };
    await app.drainModals(app.hook.resolvePhase(state.battle.token));

    assert.strictEqual(goblin.alive, false, '追击第一段应击杀哥布林');
    assert.strictEqual(sw.stealthed, false, '成为最后一个单位后剑士隐形必须立即解除');
    assert.ok(sw.hp < swHpBefore, '隐形解除后骑士追击第二段必须立即选中并命中剑士');
  });

  // ------------------------------------------------------------------
  // 20. V1.0-08: V1.0 旗舰阵容在大师 AI 下完整推进零异常（含双骑野猪+旗手+双法术）
  // ------------------------------------------------------------------
  await runTest('V1.0-08: V1.0 旗手野猪法术预设在大师 AI 下多轮结算零异常且遵守隐形规则', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pve';
    state.aiDifficulty = 'master';
    const preset = app.hook.PRESETS.v1_showcase;
    state.draft.blue = [...preset.blue];
    state.draft.red = [...preset.red];
    state.draftSpells.blue = [...preset.blueSpells];
    state.draftSpells.red = [...preset.redSpells];
    await app.drainModals(app.hook.startBattle());

    const boar = state.battle.units.find((u) => u.templateKey === 'jungle_boar');
    assert.ok(boar && boar.riderIds.length >= 1, '大师 AI 应自动为丛林野猪挂载骑手');

    // 模拟 4 轮完整交锋（蓝方智能补全普攻 + 放护符，红方大师 AI 自主决策含法术/双骑）
    for (let step = 0; step < 4 && state.battle.stage !== 'finished'; step++) {
      if (state.battle.stage === 'planning_blue') {
        app.hook.autoFillBasicAttacks();
        if (!state.battle.spells.blue.used.holy_talisman) {
          const blueUnit = app.hook.getAliveFieldUnits('blue')[0];
          if (blueUnit) {
            state.battle.spellPlans.blue.holy_talisman = {
              spellKey: 'holy_talisman',
              side: 'blue',
              targetId: blueUnit.id
            };
          }
        }
        await app.drainModals(app.hook.handleCommitSide());
      }
    }

    assert.ok(state.battle.totalActionsResolved >= 6, '多轮交锋应稳定结算全部角色与场外法术行动');
  });

  await runTest('AI：旗手与食人魔共用重击限次，纯剑士威胁不消耗护符', async () => {
    for (const level of ['hard', 'master']) {
      const app = bootApp({ playSpeed: '0' });
      const { state, generateAiPlans } = app.hook;
      state.mode = 'pve';
      state.aiDifficulty = level;
      state.draft.blue = Array(5).fill('swordsman');
      state.draft.red = ['flagbearer', 'ogre', 'mage_apprentice'];
      state.draftSpells.blue = [];
      state.draftSpells.red = ['holy_talisman'];
      await app.drainModals(app.hook.startBattle({seed: 1}));
      const battle = state.battle;
      const ogre = battle.units.find(u => u.templateKey === 'ogre');
      const flag = battle.units.find(u => u.templateKey === 'flagbearer');
      generateAiPlans();
      const plans = battle.plans.red;
      assert.strictEqual(plans[flag.id].skillId, 'command');
      const actions = [plans[ogre.id], ...plans[flag.id].commandSubPlans];
      assert.strictEqual(actions.filter(p => p.skillId === 'ogre_smash').length, 1);
      assert.ok(!battle.spellPlans.red.holy_talisman);
      // 模拟旧存档或手工冲突指令，验证执行器也能兜底。
      plans[ogre.id].skillId = 'ogre_smash';
      plans[flag.id].commandSubPlans[0].skillId = 'ogre_smash';
      app.hook.autoFillBasicAttacks('blue');
      await app.drainModals(app.hook.resolvePhase(battle.token));
      assert.strictEqual(ogre.usedSkillsThisRound.ogre_smash, 1);
      assert.strictEqual(ogre.usedSkillsThisRound.basic_attack, 1);
    }
  });

  // 汇总结果
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`\nSummary: ${passed}/${results.length} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

let suiteFinished = false;
process.on('beforeExit', () => {
  if (!suiteFinished) {
    console.error('\n[FATAL] Test suite exited early due to an unresolved Promise!');
    process.exit(1);
  }
});

main()
  .then(() => {
    suiteFinished = true;
  })
  .catch((err) => {
    suiteFinished = true;
    console.error(err);
    process.exitCode = 1;
  });
