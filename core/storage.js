/**
 * 《AI 异世界》Demo 本地存档与档案管理模块
 * 兼容浏览器全局变量（window.DemoStorage）与 Node.js（module.exports）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.DemoStorage = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const STORAGE_KEY = 'ai_isekai_demo_save_v1';
  const SCHEMA_VERSION = 1;
  const MAX_CUSTOM_DECKS = 6;
  const MAX_RECENT_MATCHES = 20;

  let memoryFallback = null;

  function createDefaultSave() {
    return {
      version: SCHEMA_VERSION,
      campaign: {
        completedLevels: [],
        unlockedLevel: 1
      },
      stats: {
        totalMatches: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        byMode: {
          sandbox: { wins: 0, losses: 0, draws: 0 },
          arena: { wins: 0, losses: 0, draws: 0 },
          campaign: { wins: 0, losses: 0, draws: 0 }
        },
        byDifficulty: {
          easy: { wins: 0, losses: 0, draws: 0 },
          normal: { wins: 0, losses: 0, draws: 0 },
          hard: { wins: 0, losses: 0, draws: 0 },
          master: { wins: 0, losses: 0, draws: 0 }
        }
      },
      recentMatches: [],
      customDecks: [],
      audio: {
        muted: false,
        sfxVolume: 0.7,
        bgmVolume: 0.35
      }
    };
  }

  function normalizeSave(raw) {
    const def = createDefaultSave();
    if (!raw || typeof raw !== 'object') return def;

    const completed = Array.isArray(raw.campaign?.completedLevels)
      ? [...new Set(raw.campaign.completedLevels.map(Number).filter((n) => n >= 1 && n <= 4))].sort((a, b) => a - b)
      : [];
    const unlocked = Math.max(
      1,
      Math.min(4, Math.max(Number(raw.campaign?.unlockedLevel) || 1, completed.length ? Math.max(...completed) + 1 : 1))
    );

    const mergeWld = (src) => ({
      wins: Math.max(0, Number(src?.wins) || 0),
      losses: Math.max(0, Number(src?.losses) || 0),
      draws: Math.max(0, Number(src?.draws) || 0)
    });

    const clampVol = (v, fb) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fb;
      return Math.max(0, Math.min(1, n));
    };

    return {
      version: SCHEMA_VERSION,
      campaign: {
        completedLevels: completed,
        unlockedLevel: unlocked
      },
      stats: {
        totalMatches: Math.max(0, Number(raw.stats?.totalMatches) || 0),
        wins: Math.max(0, Number(raw.stats?.wins) || 0),
        losses: Math.max(0, Number(raw.stats?.losses) || 0),
        draws: Math.max(0, Number(raw.stats?.draws) || 0),
        byMode: {
          sandbox: mergeWld(raw.stats?.byMode?.sandbox),
          arena: mergeWld(raw.stats?.byMode?.arena),
          campaign: mergeWld(raw.stats?.byMode?.campaign)
        },
        byDifficulty: {
          easy: mergeWld(raw.stats?.byDifficulty?.easy),
          normal: mergeWld(raw.stats?.byDifficulty?.normal),
          hard: mergeWld(raw.stats?.byDifficulty?.hard),
          master: mergeWld(raw.stats?.byDifficulty?.master)
        }
      },
      recentMatches: Array.isArray(raw.recentMatches) ? raw.recentMatches.slice(0, MAX_RECENT_MATCHES) : [],
      customDecks: Array.isArray(raw.customDecks) ? raw.customDecks.slice(0, MAX_CUSTOM_DECKS) : [],
      audio: {
        muted: Boolean(raw.audio?.muted),
        sfxVolume: clampVol(raw.audio?.sfxVolume, def.audio.sfxVolume),
        bgmVolume: clampVol(raw.audio?.bgmVolume, def.audio.bgmVolume)
      }
    };
  }

  function hasLocalStorage() {
    try {
      return typeof localStorage !== 'undefined' && localStorage !== null;
    } catch (_) {
      return false;
    }
  }

  function loadSave() {
    if (!hasLocalStorage()) {
      memoryFallback = memoryFallback ? normalizeSave(memoryFallback) : createDefaultSave();
      return JSON.parse(JSON.stringify(memoryFallback));
    }
    try {
      const text = localStorage.getItem(STORAGE_KEY);
      if (!text) return createDefaultSave();
      return normalizeSave(JSON.parse(text));
    } catch (_) {
      return createDefaultSave();
    }
  }

  function persistSave(data) {
    const clean = normalizeSave(data);
    memoryFallback = clean;
    if (hasLocalStorage()) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      } catch (_) {
        // Ignore quota / security errors cleanly
      }
    }
    return JSON.parse(JSON.stringify(clean));
  }

  function resetSave() {
    const fresh = createDefaultSave();
    return persistSave(fresh);
  }

  function getCampaignState() {
    return loadSave().campaign;
  }

  function markCampaignCleared(levelNum) {
    const n = Number(levelNum);
    if (!Number.isInteger(n) || n < 1 || n > 4) return getCampaignState();
    const save = loadSave();
    if (!save.campaign.completedLevels.includes(n)) {
      save.campaign.completedLevels.push(n);
      save.campaign.completedLevels.sort((a, b) => a - b);
    }
    save.campaign.unlockedLevel = Math.min(4, Math.max(save.campaign.unlockedLevel, n + 1));
    return persistSave(save).campaign;
  }

  function recordMatchResult(entry = {}) {
    const save = loadSave();
    const mode = ['sandbox', 'arena', 'campaign'].includes(entry.mode) ? entry.mode : 'sandbox';
    const diff = ['easy', 'normal', 'hard', 'master'].includes(entry.difficulty) ? entry.difficulty : 'normal';
    const playerSide = entry.playerSide === 'red' ? 'red' : 'blue';
    const outcome = entry.winner === 'draw' ? 'draws' : entry.winner === playerSide ? 'wins' : 'losses';

    save.stats.totalMatches += 1;
    save.stats[outcome] += 1;
    save.stats.byMode[mode][outcome] += 1;
    save.stats.byDifficulty[diff][outcome] += 1;

    const seedNum = entry.seed !== null && entry.seed !== undefined ? Number(entry.seed) : null;
    const seedLabel = entry.seedLabel
      ? String(entry.seedLabel).replace(/^#/, '').toUpperCase()
      : (seedNum !== null && Number.isFinite(seedNum)
        ? (seedNum >>> 0).toString(16).toUpperCase().padStart(6, '0')
        : null);

    save.recentMatches.unshift({
      id: `match_${Date.now()}_${save.stats.totalMatches}`,
      timestamp: Date.now(),
      mode,
      difficulty: diff,
      playerSide,
      winner: entry.winner || 'draw',
      outcome: outcome === 'wins' ? 'win' : outcome === 'losses' ? 'loss' : 'draw',
      rounds: Math.max(1, Number(entry.rounds) || 1),
      seed: seedNum,
      seedLabel,
      reason: String(entry.reason || '')
    });
    save.recentMatches = save.recentMatches.slice(0, MAX_RECENT_MATCHES);
    return persistSave(save);
  }

  function listCustomDecks() {
    return loadSave().customDecks;
  }

  function saveCustomDeck(name, units = [], spells = []) {
    const cleanName = String(name || '').trim().slice(0, 24);
    if (!cleanName || !Array.isArray(units) || units.length === 0) {
      return { ok: false, reason: '阵容名称与角色不能为空' };
    }
    const save = loadSave();
    if (save.customDecks.length >= MAX_CUSTOM_DECKS) {
      return { ok: false, reason: `最多保存 ${MAX_CUSTOM_DECKS} 套自定义阵容` };
    }
    const deck = {
      id: `deck_${Date.now()}_${save.customDecks.length + 1}`,
      name: cleanName,
      units: units.map(String),
      spells: Array.isArray(spells) ? spells.map(String) : [],
      createdAt: Date.now()
    };
    save.customDecks.unshift(deck);
    persistSave(save);
    return { ok: true, deck, decks: save.customDecks };
  }

  function deleteCustomDeck(id) {
    const save = loadSave();
    save.customDecks = save.customDecks.filter((d) => d.id !== id);
    return persistSave(save).customDecks;
  }

  function getAudioPrefs() {
    return loadSave().audio;
  }

  function setAudioPrefs(patch = {}) {
    const save = loadSave();
    save.audio = {
      muted: patch.muted !== undefined ? Boolean(patch.muted) : save.audio.muted,
      sfxVolume: patch.sfxVolume !== undefined ? Number(patch.sfxVolume) : save.audio.sfxVolume,
      bgmVolume: patch.bgmVolume !== undefined ? Number(patch.bgmVolume) : save.audio.bgmVolume
    };
    return persistSave(save).audio;
  }

  return {
    STORAGE_KEY,
    SCHEMA_VERSION,
    MAX_CUSTOM_DECKS,
    MAX_RECENT_MATCHES,
    loadSave,
    resetSave,
    getCampaignState,
    markCampaignCleared,
    recordMatchResult,
    listCustomDecks,
    saveCustomDeck,
    deleteCustomDeck,
    getAudioPrefs,
    setAudioPrefs
  };
});
