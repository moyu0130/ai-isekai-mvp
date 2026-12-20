/**
 * 《AI 异世界》零依赖 Web Audio 多声部动态战局配乐与战术音效引擎
 * - 15 条程序化战术 SFX（离线可用，零外部音频依赖）
 * - 5 首多声部奇幻主题 BGM（完整 32/64 步乐句 + 和声铺底 + 拨弦伴奏 + 低音 + 打击乐 + 空间回响）
 *   1. title         异界序曲 · 远征之誓（D 小调 96 BPM）
 *   2. explore_day   白昼行军 · 边疆侦察（G 大调/混合利底亚 112 BPM）
 *   3. skirmish      锋芒交锋 · 同格血战（E 小调 132 BPM）
 *   4. night_stealth 暗夜迷雾 · 哨塔潜行（A 小调/弗里吉亚 88 BPM）
 *   5. climax        终焉决战 · 基地危急（D 小调 146 BPM）
 * - 支持随战局自动切换（auto）与手动试听锁定；兼容既有别名 title_day / battle_night
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.DemoAudio = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const SFX_NAMES = Object.freeze([
    'click',
    'select',
    'move',
    'lock',
    'slash',
    'heavy',
    'shield',
    'taunt',
    'magic',
    'lightning',
    'heal',
    'death',
    'mine',
    'victory',
    'defeat'
  ]);

  const BGM_TRACKS = Object.freeze([
    { key: 'title', name: '异界序曲 · 远征之誓', mood: '史诗竖琴与长笛' },
    { key: 'explore_day', name: '白昼行军 · 边疆侦察', mood: '轻快鲁特与长笛' },
    { key: 'skirmish', name: '锋芒交锋 · 同格血战', mood: '号角主奏与战鼓' },
    { key: 'night_stealth', name: '暗夜迷雾 · 哨塔潜行', mood: '空灵颤笛与暗涌' },
    { key: 'climax', name: '终焉决战 · 基地危急', mood: '双声部铜管疾鼓' }
  ]);

  const BGM_THEMES = Object.freeze([
    'none',
    'title',
    'explore_day',
    'skirmish',
    'night_stealth',
    'climax',
    // 兼容 M3 初版别名
    'title_day',
    'battle_night'
  ]);

  const THEME_ALIASES = Object.freeze({
    title_day: 'title',
    battle_night: 'skirmish'
  });

  // MIDI 音高转 Hz（C4 = 60, A4 = 69）
  function midi(n) {
    return 440 * Math.pow(2, (n - 69) / 12);
  }

  // 音名解析（支持休止符 '-' 或 null）
  const NOTE_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteToHz(token) {
    if (!token || token === '-' || token === '.') return null;
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(String(token));
    if (!m) return null;
    const semi = NOTE_BASE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    const oct = Number(m[3]);
    return midi((oct + 1) * 12 + semi);
  }

  // =========================================================
  // 5 首独立多声部奇幻主题乐谱（32 步 / 8 小节，4/4 拍每步为八分音符）
  // 含：melody（主旋律）, harmony（副旋律/三度）, chords（长音和声）, arp（分解和弦）, bass（低音）, drums（鼓型）
  // =========================================================
  const SCORES = {
    // 1. 异界序曲 · 远征之誓（D 小调 96 BPM）
    title: {
      stepMs: 280,
      leadVoice: 'flute',
      arpVoice: 'harp',
      chords: [
        ['D3', 'F3', 'A3'], null, null, null, null, null, null, null,
        ['Bb2', 'D3', 'F3'], null, null, null, null, null, null, null,
        ['C3', 'E3', 'G3'], null, null, null, null, null, null, null,
        ['A2', 'C#3', 'E3'], null, null, null, null, null, null, null,
        ['D3', 'F3', 'A3'], null, null, null, null, null, null, null,
        ['G2', 'Bb2', 'D3'], null, null, null, null, null, null, null,
        ['Bb2', 'D3', 'F3'], null, null, null, ['C3', 'E3', 'G3'], null, null, null,
        ['D3', 'F3', 'A3'], null, null, null, null, null, null, null
      ],
      bass: [
        'D2', null, null, null, 'D2', null, 'A1', null,
        'Bb1', null, null, null, 'Bb1', null, 'F2', null,
        'C2', null, null, null, 'C2', null, 'G2', null,
        'A1', null, null, null, 'E2', null, 'A1', null,
        'D2', null, null, null, 'A2', null, 'D2', null,
        'G1', null, null, null, 'D2', null, 'G1', null,
        'Bb1', null, 'F2', null, 'C2', null, 'G2', null,
        'D2', null, null, null, null, null, 'A1', null
      ],
      arp: [
        'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4', 'A4',
        'Bb3', 'D4', 'F4', 'Bb4', 'F4', 'D4', 'Bb3', 'F4',
        'C4', 'E4', 'G4', 'C5', 'G4', 'E4', 'C4', 'G4',
        'A3', 'C#4', 'E4', 'A4', 'E4', 'C#4', 'A3', 'E4',
        'D4', 'F4', 'A4', 'C5', 'A4', 'F4', 'D4', 'A4',
        'G3', 'Bb3', 'D4', 'G4', 'D4', 'Bb3', 'G3', 'D4',
        'Bb3', 'D4', 'F4', 'Bb4', 'C4', 'E4', 'G4', 'C5',
        'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'E4', 'C#4'
      ],
      melody: [
        'A4', null, 'D5', 'E5', 'F5', null, 'E5', 'D5',
        'D5', null, 'C5', 'Bb4', 'A4', null, null, null,
        'G4', null, 'C5', 'D5', 'E5', null, 'D5', 'C5',
        'E5', null, 'F5', 'E5', 'C#5', null, 'A4', null,
        'D5', null, 'F5', 'G5', 'A5', null, 'G5', 'F5',
        'G5', null, 'F5', 'D5', 'Bb4', null, 'D5', null,
        'F5', null, 'E5', 'D5', 'E5', null, 'G5', 'E5',
        'D5', null, null, null, null, null, null, null
      ],
      harmony: [
        'F4', null, null, null, 'A4', null, null, null,
        'F4', null, null, null, 'D4', null, null, null,
        'E4', null, null, null, 'G4', null, null, null,
        'A4', null, null, null, 'E4', null, null, null,
        'F4', null, null, null, 'C5', null, null, null,
        'Bb4', null, null, null, 'G4', null, null, null,
        'D5', null, null, null, 'C5', null, null, null,
        'A4', null, null, null, null, null, null, null
      ],
      drums: [
        'T', null, null, null, null, null, null, null,
        'T', null, null, null, null, null, 's', null,
        'T', null, null, null, null, null, null, null,
        'T', null, null, null, 't', null, 's', null,
        'T', null, null, null, 't', null, null, null,
        'T', null, null, null, null, null, 's', null,
        'T', null, 't', null, 'T', null, 's', 's',
        'T', null, null, null, null, null, null, null
      ]
    },

    // 2. 白昼行军 · 边疆侦察（G 大调/混合利底亚 112 BPM，轻快有弹性）
    explore_day: {
      stepMs: 250,
      leadVoice: 'flute',
      arpVoice: 'lute',
      chords: [
        ['G3', 'B3', 'D4'], null, null, null, null, null, null, null,
        ['D3', 'F#3', 'A3'], null, null, null, null, null, null, null,
        ['E3', 'G3', 'B3'], null, null, null, null, null, null, null,
        ['C3', 'E3', 'G3'], null, null, null, ['D3', 'F#3', 'A3'], null, null, null,
        ['G3', 'B3', 'D4'], null, null, null, null, null, null, null,
        ['F3', 'A3', 'C4'], null, null, null, null, null, null, null,
        ['C3', 'E3', 'G3'], null, null, null, ['D3', 'F#3', 'A3'], null, null, null,
        ['G3', 'B3', 'D4'], null, null, null, null, null, null, null
      ],
      bass: [
        'G2', null, 'D3', null, 'G2', null, 'B2', null,
        'D2', null, 'A2', null, 'D2', null, 'F#2', null,
        'E2', null, 'B2', null, 'E2', null, 'G2', null,
        'C2', null, 'G2', null, 'D2', null, 'A2', null,
        'G2', null, 'D3', null, 'G2', null, 'B2', null,
        'F2', null, 'C3', null, 'F2', null, 'A2', null,
        'C2', null, 'G2', null, 'D2', null, 'A2', null,
        'G2', null, 'D3', null, 'G2', null, null, null
      ],
      arp: [
        'G4', 'B4', 'D5', 'B4', 'G4', 'D4', 'B4', 'D5',
        'F#4', 'A4', 'D5', 'A4', 'F#4', 'D4', 'A4', 'D5',
        'E4', 'G4', 'B4', 'G4', 'E4', 'B3', 'G4', 'B4',
        'E4', 'G4', 'C5', 'G4', 'F#4', 'A4', 'D5', 'A4',
        'G4', 'B4', 'D5', 'B4', 'G4', 'D4', 'B4', 'G4',
        'F4', 'A4', 'C5', 'A4', 'F4', 'C4', 'A4', 'C5',
        'E4', 'G4', 'C5', 'G4', 'F#4', 'A4', 'D5', 'F#5',
        'G5', 'D5', 'B4', 'G4', 'D4', 'B4', 'G4', null
      ],
      melody: [
        'B4', 'D5', 'G5', null, 'F#5', 'E5', 'D5', null,
        'A4', 'D5', 'F#5', null, 'E5', 'D5', 'A4', null,
        'G4', 'B4', 'E5', null, 'D5', 'C5', 'B4', null,
        'C5', null, 'E5', 'D5', 'A4', null, 'D5', null,
        'B4', 'D5', 'G5', null, 'A5', 'G5', 'F#5', 'D5',
        'F5', null, 'E5', 'C5', 'A4', null, 'C5', 'D5',
        'E5', null, 'G5', 'E5', 'F#5', null, 'A5', 'F#5',
        'G5', null, null, null, 'D5', null, null, null
      ],
      harmony: [
        'G4', null, 'B4', null, 'A4', null, 'G4', null,
        'F#4', null, 'A4', null, 'G4', null, 'F#4', null,
        'E4', null, 'G4', null, 'F#4', null, 'E4', null,
        'E4', null, 'G4', null, 'F#4', null, 'A4', null,
        'G4', null, 'B4', null, 'C5', null, 'B4', null,
        'A4', null, 'G4', null, 'F4', null, null, null,
        'G4', null, 'C5', null, 'A4', null, 'D5', null,
        'B4', null, null, null, null, null, null, null
      ],
      drums: [
        'K', null, 'h', null, 's', null, 'h', 'h',
        'K', null, 'h', null, 's', null, 'h', null,
        'K', null, 'h', null, 's', null, 'h', 'h',
        'K', null, 's', null, 'K', 's', 's', null,
        'K', null, 'h', null, 's', null, 'h', 'h',
        'K', null, 'h', 'K', 's', null, 'h', null,
        'K', null, 's', 'h', 'K', null, 's', 's',
        'K', null, 'h', null, 'T', null, null, null
      ]
    },

    // 3. 锋芒交锋 · 同格血战（E 小调 132 BPM，铜管与急促战鼓）
    skirmish: {
      stepMs: 215,
      leadVoice: 'brass',
      arpVoice: 'lute',
      chords: [
        ['E3', 'G3', 'B3'], null, null, null, ['E3', 'G3', 'B3'], null, null, null,
        ['C3', 'E3', 'G3'], null, null, null, ['D3', 'F#3', 'A3'], null, null, null,
        ['E3', 'G3', 'B3'], null, null, null, ['B2', 'D#3', 'F#3'], null, null, null,
        ['C3', 'E3', 'G3'], null, ['D3', 'F#3', 'A3'], null, ['E3', 'G3', 'B3'], null, null, null
      ],
      bass: [
        'E2', 'E2', 'E2', null, 'E2', 'E2', 'B1', 'D2',
        'C2', 'C2', 'G2', null, 'D2', 'D2', 'A2', 'F#2',
        'E2', 'E2', 'B1', 'D2', 'B1', 'B1', 'F#2', null,
        'C2', 'C2', 'D2', 'D2', 'E2', 'B1', 'E2', null
      ],
      arp: [
        'E4', 'G4', 'B4', 'E5', 'B4', 'G4', 'E4', 'B4',
        'C4', 'E4', 'G4', 'C5', 'D4', 'F#4', 'A4', 'D5',
        'E4', 'G4', 'B4', 'E5', 'B3', 'D#4', 'F#4', 'B4',
        'C4', 'E4', 'G4', 'D4', 'F#4', 'A4', 'E4', 'B4'
      ],
      melody: [
        'E5', null, 'B4', 'E5', 'G5', null, 'F#5', 'E5',
        'C5', null, 'E5', 'G5', 'F#5', null, 'D5', null,
        'E5', 'F#5', 'G5', 'A5', 'B5', null, 'F#5', null,
        'G5', 'F#5', 'E5', 'D5', 'E5', null, null, null
      ],
      harmony: [
        'B4', null, null, null, 'E5', null, 'D5', 'B4',
        'G4', null, 'C5', null, 'D5', null, 'A4', null,
        'B4', null, 'E5', null, 'D#5', null, 'B4', null,
        'E5', null, 'D5', null, 'B4', null, null, null
      ],
      drums: [
        'K', 'h', 's', 'h', 'K', 'K', 's', 'h',
        'K', 'h', 's', 'h', 'K', 's', 'T', 's',
        'K', 'h', 's', 'h', 'K', 'K', 's', 'h',
        'K', 's', 'K', 's', 'T', 'T', 's', 's'
      ]
    },

    // 4. 暗夜迷雾 · 哨塔潜行（A 小调/弗里吉亚 88 BPM，空灵悬疑）
    night_stealth: {
      stepMs: 325,
      leadVoice: 'flute',
      arpVoice: 'harp',
      chords: [
        ['A2', 'C3', 'E3'], null, null, null, null, null, null, null,
        ['Bb2', 'D3', 'F3'], null, null, null, null, null, null, null,
        ['G2', 'B2', 'D3'], null, null, null, null, null, null, null,
        ['A2', 'C3', 'E3'], null, null, null, ['E2', 'G#2', 'B2'], null, null, null
      ],
      bass: [
        'A1', null, null, null, null, null, 'E2', null,
        'Bb1', null, null, null, null, null, 'F2', null,
        'G1', null, null, null, null, null, 'D2', null,
        'A1', null, null, null, 'E1', null, null, null
      ],
      arp: [
        'A3', 'E4', null, 'C4', 'E4', null, 'B3', null,
        'Bb3', 'F4', null, 'D4', 'F4', null, 'C4', null,
        'G3', 'D4', null, 'B3', 'D4', null, 'F4', null,
        'A3', 'E4', 'C4', null, 'G#3', 'B3', 'E4', null
      ],
      melody: [
        'E5', null, null, 'C5', 'B4', null, null, null,
        'F5', null, 'E5', 'D5', 'Bb4', null, null, null,
        'D5', null, null, 'B4', 'A4', null, 'G4', null,
        'A4', null, 'C5', 'B4', 'G#4', null, null, null
      ],
      harmony: [
        null, null, 'A4', null, null, null, 'G4', null,
        null, null, 'Bb4', null, null, null, 'A4', null,
        null, null, 'G4', null, null, null, 'F4', null,
        null, null, 'E4', null, null, null, 'E4', null
      ],
      drums: [
        'T', null, null, null, null, null, 't', null,
        null, null, null, null, 'T', null, null, null,
        'T', null, null, null, null, null, 'h', null,
        null, null, 't', null, 'T', null, null, null
      ]
    },

    // 5. 终焉决战 · 基地危急（D 小调 146 BPM，宏大紧迫双声部）
    climax: {
      stepMs: 192,
      leadVoice: 'brass',
      arpVoice: 'lute',
      chords: [
        ['D3', 'F3', 'A3'], null, null, null, ['D3', 'F3', 'A3'], null, null, null,
        ['Bb2', 'D3', 'F3'], null, null, null, ['C3', 'E3', 'G3'], null, null, null,
        ['A2', 'C#3', 'E3'], null, null, null, ['D3', 'F3', 'A3'], null, null, null,
        ['G2', 'Bb2', 'D3'], null, ['A2', 'C#3', 'E3'], null, ['D3', 'F3', 'A3'], null, null, null
      ],
      bass: [
        'D2', 'D2', 'D2', 'D2', 'D2', 'A1', 'C2', 'D2',
        'Bb1', 'Bb1', 'F2', 'Bb1', 'C2', 'C2', 'G2', 'C2',
        'A1', 'A1', 'E2', 'A1', 'D2', 'D2', 'F2', 'A2',
        'G1', 'G1', 'A1', 'A1', 'D2', 'A1', 'D2', null
      ],
      arp: [
        'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4', 'A4',
        'Bb3', 'D4', 'F4', 'Bb4', 'C4', 'E4', 'G4', 'C5',
        'A3', 'C#4', 'E4', 'A4', 'D4', 'F4', 'A4', 'D5',
        'G3', 'Bb3', 'D4', 'G4', 'A3', 'C#4', 'E4', 'A4'
      ],
      melody: [
        'D5', 'D5', 'F5', 'G5', 'A5', null, 'G5', 'F5',
        'Bb5', null, 'A5', 'G5', 'G5', null, 'E5', 'C5',
        'A5', 'G5', 'F5', 'E5', 'F5', null, 'D5', 'A4',
        'Bb4', 'D5', 'E5', 'C#5', 'D5', null, null, null
      ],
      harmony: [
        'A4', null, 'D5', null, 'F5', null, 'E5', 'D5',
        'F5', null, 'D5', null, 'E5', null, 'C5', null,
        'E5', null, 'C#5', null, 'D5', null, 'A4', null,
        'G4', 'Bb4', 'A4', 'G4', 'F4', null, null, null
      ],
      drums: [
        'K', 'h', 's', 'h', 'K', 'K', 's', 's',
        'K', 'K', 's', 'h', 'K', 's', 'T', 's',
        'K', 'h', 's', 'K', 'K', 'K', 's', 's',
        'T', 'T', 's', 's', 'K', 'T', 'T', 's'
      ]
    }
  };

  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let bgmBus = null;
  let sfxGain = null;
  let bgmTimer = null;
  let bgmStep = 0;
  let currentTheme = 'none';
  let manualOverrideTheme = 'auto'; // 'auto' 或指定曲目 key
  let fadeTimer = null;
  let prefs = {
    muted: false,
    sfxVolume: 0.7,
    bgmVolume: 0.35
  };

  function clamp01(v, fb) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.max(0, Math.min(1, n));
  }

  function normalizeTheme(theme) {
    const t = THEME_ALIASES[theme] || theme;
    return SCORES[t] || t === 'none' ? t : 'none';
  }

  function loadPrefsFromStorage() {
    try {
      const storage = root && root.DemoStorage;
      if (storage && typeof storage.getAudioPrefs === 'function') {
        const stored = storage.getAudioPrefs();
        if (stored && typeof stored === 'object') {
          prefs = {
            muted: Boolean(stored.muted),
            sfxVolume: clamp01(stored.sfxVolume, prefs.sfxVolume),
            bgmVolume: clamp01(stored.bgmVolume, prefs.bgmVolume)
          };
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    return { ...prefs };
  }

  function persistPrefsToStorage() {
    try {
      const storage = root && root.DemoStorage;
      if (storage && typeof storage.setAudioPrefs === 'function') {
        storage.setAudioPrefs({ ...prefs });
      }
    } catch (_) {
      // ignore storage errors
    }
  }

  function syncGains() {
    if (!ctx || !masterGain || !sfxGain || !bgmGain) return;
    const now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(prefs.muted ? 0 : 1, now, 0.025);
    sfxGain.gain.setTargetAtTime(prefs.sfxVolume, now, 0.02);
    bgmGain.gain.setTargetAtTime(prefs.bgmVolume * 0.56, now, 0.08);
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = root && (root.AudioContext || root.webkitAudioContext);
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      bgmGain = ctx.createGain();

      // 音乐总线：柔和低通 + 立体回响延迟网络，摆脱干涩单音电子蜂鸣
      bgmBus = ctx.createGain();
      const masterLp = ctx.createBiquadFilter();
      masterLp.type = 'lowpass';
      masterLp.frequency.value = 3400;
      masterLp.Q.value = 0.7;

      bgmBus.connect(masterLp);
      masterLp.connect(bgmGain);

      if (typeof ctx.createDelay === 'function') {
        const delay = ctx.createDelay(0.6);
        delay.delayTime.value = 0.28;
        const fb = ctx.createGain();
        fb.gain.value = 0.24;
        const wet = ctx.createGain();
        wet.gain.value = 0.26;
        const delayLp = ctx.createBiquadFilter();
        delayLp.type = 'lowpass';
        delayLp.frequency.value = 2100;

        bgmBus.connect(delay);
        delay.connect(delayLp);
        delayLp.connect(fb);
        fb.connect(delay);
        delayLp.connect(wet);
        wet.connect(bgmGain);
      }

      sfxGain.connect(masterGain);
      bgmGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      syncGains();
      return ctx;
    } catch (_) {
      return null;
    }
  }

  function unlock() {
    const c = ensureContext();
    if (!c) return false;
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      c.resume().catch(() => {});
    }
    if (currentTheme !== 'none' && !bgmTimer) {
      startBgmLoop();
    }
    return true;
  }

  function tone(dest, freq, startOffset, duration, type = 'sine', peak = 0.2, freqEnd = null) {
    const c = ensureContext();
    if (!c || !dest) return;
    const t0 = c.currentTime + startOffset;
    const t1 = t0 + duration;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), t0);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t1);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  function noiseBurst(dest, startOffset, duration, filterFreq = 1200, peak = 0.16) {
    const c = ensureContext();
    if (!c || !dest) return;
    const sampleCount = Math.max(128, Math.floor(c.sampleRate * duration));
    const buffer = c.createBuffer(1, sampleCount, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.1;
    const gain = c.createGain();
    const t0 = c.currentTime + startOffset;
    gain.gain.setValueAtTime(peak, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  // =========================================================
  // 多乐器音色渲染（Harp / Lute / Strings Pad / Flute / Brass）
  // =========================================================
  function playPadChord(noteNames, duration) {
    const c = ensureContext();
    if (!c || !bgmBus || !Array.isArray(noteNames)) return;
    const t0 = c.currentTime;
    const t1 = t0 + duration;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1050;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.065, t0 + Math.min(0.32, duration * 0.22));
    g.gain.setTargetAtTime(0.0001, t1 - Math.min(0.38, duration * 0.28), 0.16);
    filter.connect(g);
    g.connect(bgmBus);

    noteNames.forEach((n) => {
      const hz = noteToHz(n);
      if (!hz) return;
      [-5, 5].forEach((det) => {
        const osc = c.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(hz, t0);
        osc.detune.value = det;
        osc.connect(filter);
        osc.start(t0);
        osc.stop(t1 + 0.15);
      });
    });
  }

  function playPluck(hz, duration, voice = 'harp', peak = 0.13) {
    const c = ensureContext();
    if (!c || !bgmBus || !hz) return;
    const t0 = c.currentTime;
    const t1 = t0 + duration;
    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const lp = c.createBiquadFilter();
    const g = c.createGain();
    osc.type = voice === 'lute' ? 'triangle' : 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(hz, t0);
    osc2.frequency.setValueAtTime(hz * 2, t0);
    const overtoneGain = c.createGain();
    overtoneGain.gain.value = voice === 'lute' ? 0.35 : 0.2;

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(voice === 'lute' ? 2400 : 2800, t0);
    lp.frequency.exponentialRampToValueAtTime(620, t1);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(lp);
    osc2.connect(overtoneGain);
    overtoneGain.connect(lp);
    lp.connect(g);
    g.connect(bgmBus);
    osc.start(t0);
    osc2.start(t0);
    osc.stop(t1 + 0.04);
    osc2.stop(t1 + 0.04);
  }

  function playLead(hz, duration, voice = 'flute', peak = 0.16) {
    const c = ensureContext();
    if (!c || !bgmBus || !hz) return;
    const t0 = c.currentTime;
    const t1 = t0 + duration;
    const osc = c.createOscillator();
    const g = c.createGain();

    if (voice === 'brass') {
      const lp = c.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, t0);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(750, t0);
      lp.frequency.exponentialRampToValueAtTime(2200, t0 + Math.min(0.09, duration * 0.25));
      lp.frequency.exponentialRampToValueAtTime(980, t1);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak * 0.8, t0 + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, t1);
      osc.connect(lp);
      lp.connect(g);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, t0);
      // 柔和颤音 LFO
      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      lfo.frequency.value = 5.2;
      lfoGain.gain.value = hz * 0.008;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t1 + 0.05);

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.05);
      g.gain.setTargetAtTime(0.0001, t1 - Math.min(0.14, duration * 0.3), 0.08);
      osc.connect(g);
    }
    g.connect(bgmBus);
    osc.start(t0);
    osc.stop(t1 + 0.06);
  }

  function playBass(hz, duration) {
    const c = ensureContext();
    if (!c || !bgmBus || !hz) return;
    const t0 = c.currentTime;
    const t1 = t0 + duration;
    const osc = c.createOscillator();
    const lp = c.createBiquadFilter();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz, t0);
    lp.type = 'lowpass';
    lp.frequency.value = 460;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.18, t0 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(lp);
    lp.connect(g);
    g.connect(bgmBus);
    osc.start(t0);
    osc.stop(t1 + 0.04);
  }

  function playDrumHit(code) {
    if (!bgmBus || !code) return;
    switch (code) {
      case 'K':
        tone(bgmBus, 118, 0, 0.16, 'sine', 0.24, 44);
        break;
      case 'T':
        tone(bgmBus, 102, 0, 0.32, 'triangle', 0.26, 60);
        break;
      case 't':
        tone(bgmBus, 140, 0, 0.2, 'triangle', 0.18, 86);
        break;
      case 's':
        noiseBurst(bgmBus, 0, 0.1, 1650, 0.12);
        tone(bgmBus, 210, 0, 0.06, 'triangle', 0.09, 130);
        break;
      case 'h':
        noiseBurst(bgmBus, 0, 0.045, 5200, 0.055);
        break;
      default:
        break;
    }
  }

  // =========================================================
  // 15 条战术 SFX
  // =========================================================
  function playSfx(name) {
    if (!SFX_NAMES.includes(name)) return false;
    if (prefs.muted || prefs.sfxVolume <= 0) return true;
    const c = ensureContext();
    if (!c || c.state === 'suspended') return false;

    switch (name) {
      case 'click':
        tone(sfxGain, 640, 0, 0.055, 'triangle', 0.14, 520);
        break;
      case 'select':
        tone(sfxGain, 520, 0, 0.07, 'sine', 0.16, 720);
        break;
      case 'move':
        tone(sfxGain, 170, 0, 0.08, 'triangle', 0.16, 120);
        tone(sfxGain, 210, 0.09, 0.07, 'triangle', 0.14, 145);
        break;
      case 'lock':
        tone(sfxGain, 440, 0, 0.08, 'square', 0.1, 440);
        tone(sfxGain, 660, 0.07, 0.13, 'triangle', 0.18, 660);
        break;
      case 'slash':
        noiseBurst(sfxGain, 0, 0.11, 2200, 0.22);
        tone(sfxGain, 320, 0, 0.1, 'sawtooth', 0.12, 110);
        break;
      case 'heavy':
        noiseBurst(sfxGain, 0, 0.18, 700, 0.28);
        tone(sfxGain, 150, 0, 0.22, 'sawtooth', 0.22, 55);
        break;
      case 'shield':
        tone(sfxGain, 360, 0, 0.14, 'triangle', 0.18, 540);
        tone(sfxGain, 720, 0.04, 0.16, 'sine', 0.12, 580);
        break;
      case 'taunt':
        tone(sfxGain, 260, 0, 0.18, 'sawtooth', 0.15, 310);
        tone(sfxGain, 390, 0.05, 0.2, 'triangle', 0.16, 390);
        break;
      case 'magic':
        tone(sfxGain, 520, 0, 0.16, 'sine', 0.16, 920);
        tone(sfxGain, 780, 0.06, 0.18, 'triangle', 0.12, 1180);
        break;
      case 'lightning':
        noiseBurst(sfxGain, 0, 0.22, 3000, 0.24);
        tone(sfxGain, 1200, 0, 0.18, 'sawtooth', 0.15, 160);
        break;
      case 'heal':
        tone(sfxGain, 523.25, 0, 0.15, 'sine', 0.15);
        tone(sfxGain, 659.25, 0.08, 0.18, 'sine', 0.15);
        tone(sfxGain, 783.99, 0.16, 0.24, 'sine', 0.14);
        break;
      case 'death':
        tone(sfxGain, 260, 0, 0.28, 'sawtooth', 0.18, 72);
        noiseBurst(sfxGain, 0.04, 0.2, 520, 0.14);
        break;
      case 'mine':
        tone(sfxGain, 880, 0, 0.11, 'sine', 0.16);
        tone(sfxGain, 1174.66, 0.08, 0.18, 'triangle', 0.16);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          tone(sfxGain, f, idx * 0.11, 0.34, 'triangle', 0.18);
        });
        break;
      case 'defeat':
        [392, 349.23, 293.66, 220].forEach((f, idx) => {
          tone(sfxGain, f, idx * 0.14, 0.36, 'sawtooth', 0.11);
        });
        break;
      default:
        break;
    }
    return true;
  }

  function stopBgmLoop() {
    if (bgmTimer !== null) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function startBgmLoop() {
    stopBgmLoop();
    const score = SCORES[currentTheme];
    if (!score) return;
    const c = ensureContext();
    if (!c || c.state === 'suspended') return;

    const len = score.melody.length;
    const stepSec = score.stepMs / 1000;

    bgmTimer = setInterval(() => {
      if (prefs.muted || prefs.bgmVolume <= 0 || !ctx || ctx.state !== 'running') return;
      const idx = bgmStep % len;

      const chord = score.chords && score.chords[idx];
      if (chord) playPadChord(chord, stepSec * 7.8);

      const bassHz = score.bass && noteToHz(score.bass[idx]);
      if (bassHz) playBass(bassHz, stepSec * 1.9);

      const arpHz = score.arp && noteToHz(score.arp[idx]);
      if (arpHz) playPluck(arpHz, stepSec * 2.3, score.arpVoice, 0.11);

      const melHz = score.melody && noteToHz(score.melody[idx]);
      if (melHz) playLead(melHz, stepSec * 2.6, score.leadVoice, 0.155);

      const harmHz = score.harmony && noteToHz(score.harmony[idx]);
      if (harmHz) playLead(harmHz, stepSec * 3.1, 'flute', 0.068);

      const drum = score.drums && score.drums[idx];
      if (drum) playDrumHit(drum);

      bgmStep += 1;
    }, score.stepMs);
  }

  function setBgmTheme(theme, opts = {}) {
    const requested = normalizeTheme(theme);
    const force = Boolean(opts.force);
    if (!force && manualOverrideTheme !== 'auto' && requested !== 'none') {
      return currentTheme;
    }
    if (requested === currentTheme && (bgmTimer || requested === 'none')) return currentTheme;

    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }

    if (requested === 'none') {
      currentTheme = 'none';
      bgmStep = 0;
      stopBgmLoop();
      return currentTheme;
    }

    if (ctx && bgmGain && bgmTimer) {
      // 立即更新对外可见主题名（避免 UI 文案滞后一拍），同时 220ms 柔和淡出再切新曲
      currentTheme = requested;
      bgmGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        bgmStep = 0;
        startBgmLoop();
        syncGains();
      }, 220);
      return currentTheme;
    }

    currentTheme = requested;
    bgmStep = 0;
    if (ctx && ctx.state === 'running') {
      startBgmLoop();
      syncGains();
    }
    return currentTheme;
  }

  function setManualTrackOverride(trackOrAuto) {
    if (!trackOrAuto || trackOrAuto === 'auto') {
      manualOverrideTheme = 'auto';
      return 'auto';
    }
    const norm = normalizeTheme(trackOrAuto);
    if (!SCORES[norm]) return manualOverrideTheme;
    manualOverrideTheme = norm;
    setBgmTheme(norm, { force: true });
    return manualOverrideTheme;
  }

  // 动态战局选曲：沙盘模式
  function resolveSandboxBgmTheme(game) {
    if (!game) return 'title';
    if (game.stage === 'finished') return 'title';
    const bHp = game.bases?.blue?.hp;
    const bMax = game.bases?.blue?.maxHp;
    const rHp = game.bases?.red?.hp;
    const rMax = game.bases?.red?.maxHp;
    const blueCrit = bHp !== null && bHp !== undefined && bMax && bHp / bMax <= 0.4;
    const redCrit = rHp !== null && rHp !== undefined && rMax && rHp / rMax <= 0.4;
    const combatNodes = Object.keys(game.combats || {});
    const baseUnderSiege = combatNodes.includes(game.bases?.blue?.nodeId) || combatNodes.includes(game.bases?.red?.nodeId);
    if (blueCrit || redCrit || baseUnderSiege || (game.round >= 15 && combatNodes.length > 0)) {
      return 'climax';
    }
    if (combatNodes.length > 0) return 'skirmish';
    const mapMod = root && root.SandboxMap;
    const dn = mapMod && typeof mapMod.getDayNightInfo === 'function' ? mapMod.getDayNightInfo(game.round || 1) : null;
    if (dn && dn.phase === 'night') return 'night_stealth';
    return 'explore_day';
  }

  // 动态战局选曲：经典竞技场
  function resolveArenaBgmTheme(battle) {
    if (!battle || battle.stage === 'finished') return 'title';
    const blueAlive = (battle.units || []).filter((u) => u.alive && u.side === 'blue').length;
    const redAlive = (battle.units || []).filter((u) => u.alive && u.side === 'red').length;
    if ((battle.fatigueLevel || 0) > 0 || (battle.round || 1) >= 5 || blueAlive <= 1 || redAlive <= 1) {
      return 'climax';
    }
    return 'skirmish';
  }

  function syncSandboxTheme(game) {
    const t = resolveSandboxBgmTheme(game);
    return setBgmTheme(t);
  }

  function syncArenaTheme(battle) {
    const t = resolveArenaBgmTheme(battle);
    return setBgmTheme(t);
  }

  function getTrackInfo(key) {
    const norm = normalizeTheme(key);
    return BGM_TRACKS.find((t) => t.key === norm) || null;
  }

  function getPrefs() {
    return {
      ...prefs,
      theme: currentTheme,
      trackInfo: getTrackInfo(currentTheme),
      override: manualOverrideTheme
    };
  }

  function updatePrefs(patch = {}) {
    prefs = {
      muted: patch.muted !== undefined ? Boolean(patch.muted) : prefs.muted,
      sfxVolume: patch.sfxVolume !== undefined ? clamp01(patch.sfxVolume, prefs.sfxVolume) : prefs.sfxVolume,
      bgmVolume: patch.bgmVolume !== undefined ? clamp01(patch.bgmVolume, prefs.bgmVolume) : prefs.bgmVolume
    };
    persistPrefsToStorage();
    syncGains();
    return getPrefs();
  }

  function toggleMute() {
    return updatePrefs({ muted: !prefs.muted });
  }

  loadPrefsFromStorage();

  if (root && root.document && typeof root.document.addEventListener === 'function') {
    const onceUnlock = () => {
      unlock();
      root.document.removeEventListener('pointerdown', onceUnlock);
      root.document.removeEventListener('keydown', onceUnlock);
    };
    root.document.addEventListener('pointerdown', onceUnlock, { passive: true });
    root.document.addEventListener('keydown', onceUnlock, { passive: true });
  }

  return {
    SFX_NAMES,
    BGM_THEMES,
    BGM_TRACKS,
    unlock,
    playSfx,
    setBgmTheme,
    setManualTrackOverride,
    resolveSandboxBgmTheme,
    resolveArenaBgmTheme,
    syncSandboxTheme,
    syncArenaTheme,
    getTrackInfo,
    getPrefs,
    updatePrefs,
    toggleMute
  };
});
