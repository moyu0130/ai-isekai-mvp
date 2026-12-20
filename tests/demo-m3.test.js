/**
 * 《AI 异世界》Demo 里程碑 M3 自动化测试套件
 * 覆盖：12 张路线 A WebP 立绘校验、core/assets.js 键集合与渲染辅助、core/audio.js 离线合成与存档同步、PWA/HTML 注册同步
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const Templates = require(path.join(ROOT, 'core/templates.js'));
const Storage = require(path.join(ROOT, 'core/storage.js'));
const Assets = require(path.join(ROOT, 'core/assets.js'));
const AudioMod = require(path.join(ROOT, 'core/audio.js'));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const EXPECTED_KEYS = [
  ...Object.keys(Templates.UNIT_TEMPLATES),
  ...Object.keys(Templates.SPELLS)
];

test('core/assets.js 与 core/templates.js 的 10 角色 + 2 法术键集合 100% 对齐', () => {
  const assetKeys = Object.keys(Assets.PORTRAITS).sort();
  const expectedSorted = [...EXPECTED_KEYS].sort();
  assert.deepStrictEqual(assetKeys, expectedSorted);
  assetKeys.forEach((k) => {
    assert.strictEqual(Assets.getPortraitUrl(k), `./assets/portraits/${k}.webp`);
    const html = Assets.renderPortraitHtml(k, { size: 'sm' });
    assert.ok(html.includes(`<img src="./assets/portraits/${k}.webp"`), `HTML 渲染缺少图片标签: ${k}`);
    const svg = Assets.renderSvgTokenPortrait(k, 100, 100, 12, '#e2b857', `clip_${k}`);
    assert.ok(svg.includes(`href="./assets/portraits/${k}.webp"`), `SVG 渲染缺少 image href: ${k}`);
  });
});

test('12 张路线 A WebP 立绘 + 2 张棋盘地形底图均存在、文件头合法且总体积 < 2MB', () => {
  let totalBytes = 0;
  EXPECTED_KEYS.forEach((k) => {
    const filePath = path.join(ROOT, 'assets', 'portraits', `${k}.webp`);
    assert.ok(fs.existsSync(filePath), `缺少立绘文件: ${filePath}`);
    const buf = fs.readFileSync(filePath);
    assert.ok(buf.length > 500, `立绘文件异常过小: ${k} (${buf.length} bytes)`);
    assert.strictEqual(buf.slice(0, 4).toString('ascii'), 'RIFF', `非 RIFF 容器: ${k}`);
    assert.strictEqual(buf.slice(8, 12).toString('ascii'), 'WEBP', `非 WebP 格式: ${k}`);
    totalBytes += buf.length;
  });
  ['day', 'night'].forEach((phase) => {
    const mapPath = path.join(ROOT, 'assets', 'maps', `board-${phase}.webp`);
    assert.ok(fs.existsSync(mapPath), `缺少棋盘底图: ${mapPath}`);
    assert.strictEqual(Assets.getBoardMapUrl(phase === 'night'), `./assets/maps/board-${phase}.webp`);
    const buf = fs.readFileSync(mapPath);
    assert.strictEqual(buf.slice(0, 4).toString('ascii'), 'RIFF', `非 RIFF 容器: board-${phase}`);
    assert.strictEqual(buf.slice(8, 12).toString('ascii'), 'WEBP', `非 WebP 格式: board-${phase}`);
    totalBytes += buf.length;
  });
  const totalMb = totalBytes / (1024 * 1024);
  console.log(`   (12 立绘 + 2 棋盘底图总体积: ${(totalBytes / 1024).toFixed(1)} KB)`);
  assert.ok(totalMb < 2, `美术资源总体积超限: ${totalMb.toFixed(2)} MB`);
});

test('core/audio.js 具备 15 条 SFX、5 首多声部动态 BGM 与随战局自动切换逻辑', () => {
  assert.strictEqual(AudioMod.SFX_NAMES.length, 15);
  assert.strictEqual(AudioMod.BGM_TRACKS.length, 5);
  ['title', 'explore_day', 'skirmish', 'night_stealth', 'climax'].forEach((k) => {
    assert.ok(AudioMod.BGM_TRACKS.some((t) => t.key === k), `缺少曲目: ${k}`);
    assert.ok(AudioMod.BGM_THEMES.includes(k));
  });

  // 兼容旧别名
  assert.strictEqual(AudioMod.setBgmTheme('title_day'), 'title');
  assert.strictEqual(AudioMod.setBgmTheme('battle_night'), 'skirmish');
  assert.strictEqual(AudioMod.setBgmTheme('none'), 'none');

  // 沙盘动态选曲：探索 -> 交战 -> 基地危急/决战 -> 结束序曲
  assert.strictEqual(AudioMod.resolveSandboxBgmTheme({ stage: 'finished' }), 'title');
  assert.strictEqual(
    AudioMod.resolveSandboxBgmTheme({
      stage: 'planning_blue',
      round: 2,
      combats: {},
      bases: { blue: { nodeId: 'H', hp: 150, maxHp: 150 }, red: { nodeId: 'G', hp: 150, maxHp: 150 } }
    }),
    'explore_day'
  );
  assert.strictEqual(
    AudioMod.resolveSandboxBgmTheme({
      stage: 'planning_blue',
      round: 3,
      combats: { M5: {} },
      bases: { blue: { nodeId: 'H', hp: 150, maxHp: 150 }, red: { nodeId: 'G', hp: 150, maxHp: 150 } }
    }),
    'skirmish'
  );
  assert.strictEqual(
    AudioMod.resolveSandboxBgmTheme({
      stage: 'planning_blue',
      round: 6,
      combats: { G: {} },
      bases: { blue: { nodeId: 'H', hp: 150, maxHp: 150 }, red: { nodeId: 'G', hp: 50, maxHp: 150 } }
    }),
    'climax'
  );

  // 竞技场动态选曲
  assert.strictEqual(AudioMod.resolveArenaBgmTheme(null), 'title');
  assert.strictEqual(
    AudioMod.resolveArenaBgmTheme({ stage: 'planning_blue', round: 1, fatigueLevel: 0, units: [{ side: 'blue', alive: true }, { side: 'blue', alive: true }, { side: 'red', alive: true }, { side: 'red', alive: true }] }),
    'skirmish'
  );
  assert.strictEqual(
    AudioMod.resolveArenaBgmTheme({ stage: 'planning_blue', round: 6, fatigueLevel: 1, units: [{ side: 'blue', alive: true }, { side: 'red', alive: true }] }),
    'climax'
  );

  // 手动试听锁定与恢复自动
  assert.strictEqual(AudioMod.setManualTrackOverride('climax'), 'climax');
  assert.strictEqual(AudioMod.getPrefs().theme, 'climax');
  assert.strictEqual(AudioMod.setManualTrackOverride('auto'), 'auto');

  // 静音与音量调节不抛错
  AudioMod.updatePrefs({ muted: true, sfxVolume: 0.4, bgmVolume: 0.2 });
  assert.strictEqual(AudioMod.getPrefs().muted, true);
  assert.strictEqual(AudioMod.getPrefs().sfxVolume, 0.4);
  assert.strictEqual(AudioMod.getPrefs().bgmVolume, 0.2);

  // 未注入 window.AudioContext 的 Node 环境调用 playSfx 返回 boolean 且不崩溃
  AudioMod.updatePrefs({ muted: false });
  const r = AudioMod.playSfx('slash');
  assert.strictEqual(typeof r, 'boolean');
  Storage.resetSave();
});

test('index.html 与 sw.js 已同步注册全部 M3 模块、12 张立绘与 2 张棋盘底图', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

  ['core/assets.js', 'core/audio.js', 'btnAudioPanel', 'audioPopover', 'audioTrackPills', 'btnAudioMuteToggle', 'rngSfxVol', 'rngBgmVol'].forEach((tok) => {
    assert.ok(html.includes(tok), `index.html 缺少 ${tok}`);
  });
  ['ai-isekai-shell-v1.3.2-m3plus', './core/assets.js', './core/audio.js', './assets/maps/board-day.webp', './assets/maps/board-night.webp'].forEach((tok) => {
    assert.ok(sw.includes(tok), `sw.js 缺少 ${tok}`);
  });
  EXPECTED_KEYS.forEach((k) => {
    assert.ok(sw.includes(`./assets/portraits/${k}.webp`), `sw.js 缺少立绘缓存: ${k}`);
  });
});

console.log(`\n全部 ${passed} 项 M3 自动化测试通过。`);
