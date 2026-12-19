/**
 * 《AI 异世界》棋盘沙盘模式 V1.0 — 地图路网、昼夜周期与视野算法模块
 * 兼容浏览器全局变量（window.SandboxMap）与 Node.js（module.exports）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SandboxMap = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const NODES = {};
  const EDGES = [];
  const ADJ = {};

  function addNode(id, meta) {
    NODES[id] = Object.freeze({ id, ...meta });
    if (!ADJ[id]) ADJ[id] = [];
  }

  function addEdge(a, b) {
    if (!NODES[a] || !NODES[b]) {
      throw new Error(`Invalid edge endpoints: ${a} - ${b}`);
    }
    if (!ADJ[a].includes(b)) {
      ADJ[a].push(b);
      ADJ[b].push(a);
      EDGES.push([a, b]);
    }
  }

  // 1. 构建 37 节点：2 座大本营 + 27 个主路节点 + 8 个岔路节点
  addNode('H', { lane: 'base', col: 0, row: 1, x: 60, y: 230, label: 'H·人类本营', isMainLane: false, isBase: true, baseSide: 'blue' });
  addNode('G', { lane: 'base', col: 10, row: 1, x: 1060, y: 230, label: 'G·哥布林本营', isMainLane: false, isBase: true, baseSide: 'red' });

  for (let i = 1; i <= 9; i++) {
    const x = 150 + (i - 1) * 100;
    addNode(`U${i}`, { lane: 'U', col: i, row: 0, x, y: 65, label: `U${i}`, isMainLane: true, isBase: false });
    addNode(`M${i}`, { lane: 'M', col: i, row: 1, x, y: 230, label: `M${i}`, isMainLane: true, isBase: false });
    addNode(`D${i}`, { lane: 'D', col: i, row: 2, x, y: 395, label: `D${i}`, isMainLane: true, isBase: false });
  }

  // 位置 4 岔路内部节点
  addNode('X1', { lane: 'cross', col: 4, row: 0.5, x: 450, y: 148, label: 'X1', isMainLane: false, isBase: false });
  addNode('X2', { lane: 'cross', col: 4, row: 1.5, x: 450, y: 312, label: 'X2', isMainLane: false, isBase: false });

  // 位置 6 岔路内部节点
  addNode('Y1', { lane: 'cross', col: 6, row: 0.33, x: 650, y: 120, label: 'Y1', isMainLane: false, isBase: false });
  addNode('Y2', { lane: 'cross', col: 6, row: 0.67, x: 650, y: 175, label: 'Y2', isMainLane: false, isBase: false });
  addNode('Y3', { lane: 'cross', col: 6, row: 1.33, x: 650, y: 285, label: 'Y3', isMainLane: false, isBase: false });
  addNode('Y4', { lane: 'cross', col: 6, row: 1.67, x: 650, y: 340, label: 'Y4', isMainLane: false, isBase: false });

  // 位置 8 岔路内部节点
  addNode('Z1', { lane: 'cross', col: 8, row: 0.5, x: 850, y: 148, label: 'Z1', isMainLane: false, isBase: false });
  addNode('Z2', { lane: 'cross', col: 8, row: 1.5, x: 850, y: 312, label: 'Z2', isMainLane: false, isBase: false });

  // 2. 构建 46 条双向边（三条主路 30 条 + 四处换线口 16 条）
  ['U', 'M', 'D'].forEach((lane) => {
    addEdge('H', `${lane}1`);
    for (let i = 1; i < 9; i++) {
      addEdge(`${lane}${i}`, `${lane}${i + 1}`);
    }
    addEdge(`${lane}9`, 'G');
  });

  // 位置 2：U2-M2, M2-D2（各 1 步）
  addEdge('U2', 'M2');
  addEdge('M2', 'D2');

  // 位置 4：U4-X1-M4, M4-X2-D4（每段 2 步）
  addEdge('U4', 'X1');
  addEdge('X1', 'M4');
  addEdge('M4', 'X2');
  addEdge('X2', 'D4');

  // 位置 6：U6-Y1-Y2-M6, M6-Y3-Y4-D6（每段 3 步）
  addEdge('U6', 'Y1');
  addEdge('Y1', 'Y2');
  addEdge('Y2', 'M6');
  addEdge('M6', 'Y3');
  addEdge('Y3', 'Y4');
  addEdge('Y4', 'D6');

  // 位置 8：U8-Z1-M8, M8-Z2-D8（每段 2 步）
  addEdge('U8', 'Z1');
  addEdge('Z1', 'M8');
  addEdge('M8', 'Z2');
  addEdge('Z2', 'D8');

  const NODE_IDS = Object.freeze(Object.keys(NODES));

  // 3. 静态无阻挡最短距离缓存
  const STATIC_DIST = {};
  NODE_IDS.forEach((src) => {
    const dist = { [src]: 0 };
    const q = [src];
    for (let head = 0; head < q.length; head++) {
      const cur = q[head];
      const d = dist[cur];
      for (const nxt of ADJ[cur]) {
        if (dist[nxt] === undefined) {
          dist[nxt] = d + 1;
          q.push(nxt);
        }
      }
    }
    STATIC_DIST[src] = dist;
  });

  function getStaticDistances(fromId) {
    return STATIC_DIST[fromId] || {};
  }

  function getStaticDistance(a, b) {
    return STATIC_DIST[a] && STATIC_DIST[a][b] !== undefined ? STATIC_DIST[a][b] : Infinity;
  }

  /**
   * 考虑敌占格阻挡的受限 BFS：
   * - 可看见/进入 blockingNodeSet 中的格，但不能穿过该格向后继续计算视野或移动路径。
   * - 若有另一条可通行绕行路径，自动按绕行后的最短步数判断。
   */
  function getBlockedDistances(fromId, maxSteps, blockingNodeSet = null) {
    if (!NODES[fromId]) return {};
    const limit = maxSteps === undefined || maxSteps === null ? Infinity : maxSteps;
    const dist = { [fromId]: 0 };
    const parent = { [fromId]: null };
    const q = [fromId];

    for (let head = 0; head < q.length; head++) {
      const cur = q[head];
      const d = dist[cur];
      if (d >= limit) continue;

      // 从敌占格不再向外扩展（起点除外，因为起点本就在战局内或自身所在格）
      if (cur !== fromId && blockingNodeSet && blockingNodeSet.has(cur)) {
        continue;
      }

      for (const nxt of ADJ[cur]) {
        if (dist[nxt] === undefined) {
          dist[nxt] = d + 1;
          parent[nxt] = cur;
          q.push(nxt);
        }
      }
    }
    return { dist, parent };
  }

  function reconstructPath(parent, fromId, toId) {
    if (toId === fromId || parent[toId] === undefined) return [];
    const path = [];
    let cur = toId;
    while (cur && cur !== fromId) {
      path.push(cur);
      cur = parent[cur];
    }
    path.reverse();
    return path;
  }

  function findShortestPath(fromId, toId, blockingNodeSet = null) {
    if (!NODES[fromId] || !NODES[toId] || fromId === toId) return [];
    const { dist, parent } = getBlockedDistances(fromId, Infinity, blockingNodeSet);
    if (dist[toId] === undefined) return null;
    return reconstructPath(parent, fromId, toId);
  }

  function getReachablePaths(fromId, moveSteps, blockingNodeSet = null) {
    const { dist, parent } = getBlockedDistances(fromId, moveSteps, blockingNodeSet);
    const paths = {};
    Object.keys(dist).forEach((nid) => {
      if (nid === fromId) return;
      paths[nid] = reconstructPath(parent, fromId, nid);
    });
    return paths;
  }

  function getMoveRange(spd) {
    return Math.max(1, Math.ceil(Math.max(1, spd) / 5));
  }

  function getDayNightInfo(round) {
    const r = Math.max(1, round || 1);
    const isNight = Math.floor((r - 1) / 7) % 2 === 1;
    if (!isNight) {
      return {
        phase: 'day',
        label: '白天',
        icon: '☀️',
        unitVision: 3,
        hiddenMineVision: 6,
        towerVision: 6
      };
    }
    return {
      phase: 'night',
      label: '黑夜',
      icon: '🌙',
      unitVision: 2,
      hiddenMineVision: 4,
      towerVision: 4
    };
  }

  // 静态任务候选池：
  // 矿场：距 H、G 均至少 4 步（15 格，含 U/M/D 4~6, X1, X2, Y1~Y4，不含 Z1/Z2）
  const MINE_CANDIDATE_NODES = Object.freeze(
    NODE_IDS.filter((id) => !NODES[id].isBase && getStaticDistance(id, 'H') >= 4 && getStaticDistance(id, 'G') >= 4)
  );

  // 哨塔：仅主路，距 H、G 均至少 3 步（15 格：U3~U7, M3~M7, D3~D7）
  const TOWER_CANDIDATE_NODES = Object.freeze(
    NODE_IDS.filter((id) => NODES[id].isMainLane && getStaticDistance(id, 'H') >= 3 && getStaticDistance(id, 'G') >= 3)
  );

  return {
    NODES,
    NODE_IDS,
    EDGES,
    ADJ,
    MINE_CANDIDATE_NODES,
    TOWER_CANDIDATE_NODES,
    getStaticDistances,
    getStaticDistance,
    getBlockedDistances,
    findShortestPath,
    getReachablePaths,
    getMoveRange,
    getDayNightInfo
  };
});
