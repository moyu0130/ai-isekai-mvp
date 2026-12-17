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

  const presetBtns = ['all_stars', 'knight_trial', 'shaman_wolf', 'classic'].map((p) => {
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
      cancelPendingSkill,
      undoLastPlan,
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
        const pick = opts.mountMatch
          ? btns.find((b) => b.textContent.includes(opts.mountMatch))
          : btns[0];
        if (pick) pick.click();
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
  console.log('Running AI Isekai v0.2.1 Automated Regression Suite...\n');

  // ------------------------------------------------------------------
  // 1. P0-01: 终局防僵局机制（双盾卫互刮触发停滞预警 + 真实疲劳伤害）
  // ------------------------------------------------------------------
  await runTest('P0-01: 双盾卫零掉血循环触发停滞预警与无视护盾/坚韧的疲劳真伤', async () => {
    const app = bootApp({ playSpeed: '0' });
    const { state } = app.hook;
    state.mode = 'pvp';
    state.draft.blue = ['shieldbearer'];
    state.draft.red = ['shieldbearer'];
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
    state.draft.red = ['goblin', 'goblin_shaman', 'wolf', 'ogre']; // 1+4+4+7 = 16 > 12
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
    await app.drainModals(app.hook.startBattle(), { mountMatch: '哥布林' });

    const knight = state.battle.units.find((u) => u.templateKey === 'knight');
    const wolf = state.battle.units.find((u) => u.templateKey === 'wolf');
    const goblin = state.battle.units.find((u) => u.templateKey === 'goblin');
    assert.strictEqual(wolf.riderId, goblin.id, '座狼应成功挂载哥布林');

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
