/**
 * 《AI 异世界》新手引导与精简教学局自动化验证测试
 * 运行：node tests/tutorial.test.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Tutorial = require('../tutorial');

const results = [];

function runTest(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err && err.stack ? err.stack : err}`);
  }
}

console.log('Running AI Isekai Tutorial Onboarding Test Suite...\n');

runTest('G01: 新手引导步骤配置完整（沙盘 6 步 + 竞技场 4 步）', () => {
  assert.strictEqual(Array.isArray(Tutorial.SANDBOX_STEPS), true);
  assert.strictEqual(Tutorial.SANDBOX_STEPS.length, 6, '沙盘新手引导必须包含 6 个步骤');
  assert.strictEqual(Array.isArray(Tutorial.ARENA_STEPS), true);
  assert.strictEqual(Tutorial.ARENA_STEPS.length, 4, '经典竞技场新手引导必须包含 4 个步骤');

  Tutorial.SANDBOX_STEPS.forEach((s, idx) => {
    assert.ok(s.id && s.title && s.body && s.selector, `沙盘第 ${idx + 1} 步字段必须完整`);
  });
  Tutorial.ARENA_STEPS.forEach((s, idx) => {
    assert.ok(s.id && s.title && s.body && s.selector, `竞技场第 ${idx + 1} 步字段必须完整`);
  });
});

runTest('G02: 打开、翻页、边界钳位、模式同步与关闭状态流转正常', () => {
  Tutorial.resetProgress();
  let st = Tutorial.open('sandbox', 0);
  assert.strictEqual(st.open, true);
  assert.strictEqual(st.mode, 'sandbox');
  assert.strictEqual(st.stepIndex, 0);

  st = Tutorial.next();
  assert.strictEqual(st.stepIndex, 1);

  st = Tutorial.prev();
  assert.strictEqual(st.stepIndex, 0);

  st = Tutorial.prev();
  assert.strictEqual(st.stepIndex, 0, '首步再上一步仍保持在第 0 步');

  st = Tutorial.goTo(99);
  assert.strictEqual(st.stepIndex, 5, '超界跳转应钳位到最后一步');

  // 末尾点击下一步关闭引导
  st = Tutorial.next();
  assert.strictEqual(st.open, false);

  // 打开状态切换玩法模式时自动同步对应引导卡组
  Tutorial.open('sandbox', 2);
  Tutorial.onUiUpdated('arena');
  st = Tutorial.getState();
  assert.strictEqual(st.mode, 'arena');
  assert.strictEqual(st.stepIndex, 0, '切换模式后应重定位到新模式第 1 步');

  Tutorial.close(true);
  assert.strictEqual(Tutorial.isOpen(), false);
});

runTest('G03: 实操任务追踪与新手提示横幅关闭持久化状态正确', () => {
  Tutorial.resetProgress();
  assert.strictEqual(Tutorial.isBannerDismissed(), false);

  Tutorial.open('sandbox', 1);
  Tutorial.notifyAction('move');
  Tutorial.notifyAction('commit');
  const st = Tutorial.getState();
  assert.strictEqual(st.completedTasks.move, true, '完成行军/撤退指令后应标记 move 任务已完成');
  assert.strictEqual(st.completedTasks.commit, true, '提交回合结算后应标记 commit 任务已完成');

  Tutorial.dismissBanner();
  assert.strictEqual(Tutorial.isBannerDismissed(), true, '点击不再提示后应记录关闭状态');
  Tutorial.close(true);
});

runTest('G04: index.html 与 sandbox-ui.js 正确挂载入口按钮、悬浮容器及 3 旗精简教学局', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const sandboxUi = fs.readFileSync(path.join(__dirname, '..', 'sandbox-ui.js'), 'utf8');

  assert.ok(html.includes('id="btnStartTutorial"'), 'index.html 顶栏必须包含 #btnStartTutorial 按钮');
  assert.ok(html.includes('id="tutorialDock"'), 'index.html 必须包含 #tutorialDock 悬浮面板容器');
  assert.ok(html.includes('src="tutorial.js"'), 'index.html 必须加载 tutorial.js');

  assert.ok(sandboxUi.includes('startTutorialScenario'), 'sandbox-ui.js 必须实现 3 旗精简教学局入口');
  assert.ok(sandboxUi.includes('window.SandboxUIController'), 'sandbox-ui.js 必须暴露 SandboxUIController');
  assert.ok(sandboxUi.includes('id="sbTutorialBanner"'), 'sandbox-ui.js 必须渲染新手提示条 #sbTutorialBanner');
});

const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`\nSummary: ${passed}/${results.length} passed, ${failed} failed.`);
if (failed > 0) {
  process.exitCode = 1;
}
