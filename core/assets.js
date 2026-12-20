/**
 * 《AI 异世界》路线 A 美术资源注册表（10 角色 + 2 场外法术立绘与 SVG 头像辅助）
 * 兼容浏览器全局变量（window.GameAssets）与 Node.js（module.exports）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.GameAssets = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const PORTRAITS = Object.freeze({
    swordsman: {
      key: 'swordsman',
      url: './assets/portraits/swordsman.webp',
      faction: 'human',
      fallback: '⚔️',
      label: '剑士'
    },
    shieldbearer: {
      key: 'shieldbearer',
      url: './assets/portraits/shieldbearer.webp',
      faction: 'human',
      fallback: '🛡️',
      label: '盾卫'
    },
    mage_apprentice: {
      key: 'mage_apprentice',
      url: './assets/portraits/mage_apprentice.webp',
      faction: 'human',
      fallback: '🪄',
      label: '魔法学徒'
    },
    knight: {
      key: 'knight',
      url: './assets/portraits/knight.webp',
      faction: 'human',
      fallback: '🐎',
      label: '骑士'
    },
    flagbearer: {
      key: 'flagbearer',
      url: './assets/portraits/flagbearer.webp',
      faction: 'human',
      fallback: '🚩',
      label: '旗手'
    },
    goblin: {
      key: 'goblin',
      url: './assets/portraits/goblin.webp',
      faction: 'goblin',
      fallback: '👺',
      label: '哥布林'
    },
    goblin_shaman: {
      key: 'goblin_shaman',
      url: './assets/portraits/goblin_shaman.webp',
      faction: 'goblin',
      fallback: '🔮',
      label: '哥布林萨满'
    },
    wolf: {
      key: 'wolf',
      url: './assets/portraits/wolf.webp',
      faction: 'goblin',
      fallback: '🐺',
      label: '座狼'
    },
    jungle_boar: {
      key: 'jungle_boar',
      url: './assets/portraits/jungle_boar.webp',
      faction: 'goblin',
      fallback: '🐗',
      label: '丛林野猪'
    },
    ogre: {
      key: 'ogre',
      url: './assets/portraits/ogre.webp',
      faction: 'goblin',
      fallback: '👹',
      label: '食人魔'
    },
    holy_talisman: {
      key: 'holy_talisman',
      url: './assets/portraits/holy_talisman.webp',
      faction: 'spell',
      fallback: '🧿',
      label: '神圣护符'
    },
    invisibility_spell: {
      key: 'invisibility_spell',
      url: './assets/portraits/invisibility_spell.webp',
      faction: 'spell',
      fallback: '🌫️',
      label: '隐形法术'
    }
  });

  function escapeAttr(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function getPortraitUrl(key) {
    return PORTRAITS[key] ? PORTRAITS[key].url : '';
  }

  function renderPortraitHtml(key, opts = {}) {
    const entry = PORTRAITS[key];
    const size = ['xs', 'sm', 'md', 'lg'].includes(opts.size) ? opts.size : 'md';
    const faction = opts.faction || (entry ? entry.faction : 'human');
    const alt = escapeAttr(opts.alt || (entry ? entry.label : key));
    const extraCls = opts.className ? ` ${escapeAttr(opts.className)}` : '';
    if (!entry) {
      return `<span class="portrait-frame portrait-${size} faction-${escapeAttr(faction)}${extraCls}" aria-label="${alt}"><span class="portrait-fallback">${escapeAttr(opts.fallback || '⚔')}</span></span>`;
    }
    return `<span class="portrait-frame portrait-${size} faction-${escapeAttr(faction)}${extraCls}"><img src="${escapeAttr(entry.url)}" alt="${alt}" loading="lazy" decoding="async" /></span>`;
  }

  function renderSvgTokenPortrait(key, x, y, r, ringColor, clipId) {
    const entry = PORTRAITS[key];
    if (!entry) return '';
    const safeClip = escapeAttr(clipId);
    const size = r * 2;
    return `
      <g class="sb-token-portrait" pointer-events="none">
        <circle cx="${x}" cy="${y}" r="${r + 1.5}" fill="#0f172a" stroke="${escapeAttr(ringColor || '#e2b857')}" stroke-width="2" />
        <image href="${escapeAttr(entry.url)}" x="${x - r}" y="${y - r}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${safeClip})" />
      </g>
    `;
  }

  const BOARD_MAPS = Object.freeze({
    day: './assets/maps/board-day.webp',
    night: './assets/maps/board-night.webp'
  });

  function getBoardMapUrl(isNight = false) {
    return isNight ? BOARD_MAPS.night : BOARD_MAPS.day;
  }

  return {
    PORTRAITS,
    BOARD_MAPS,
    getPortraitUrl,
    getBoardMapUrl,
    renderPortraitHtml,
    renderSvgTokenPortrait
  };
});
