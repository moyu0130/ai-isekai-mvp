# AI 异世界 · Demo v1.0

融合 **同步暗牌战术博弈** 与 **37 节点昼夜迷雾三线沙盘** 的零构建回合制策略网页游戏（支持 PWA 离线缓存与桌面安装）。

🌐 **公网在线试玩**：<https://moyu0130.github.io/ai-isekai-mvp/>

---

## 核心特色

- **双模式无缝切换**：
  - **4 关渐进式教学战役**：速度与嘲讽 → 旗手与骑乘 → 行军与夺矿 → 暗夜哨塔决战（逐关解锁存档）
  - **棋盘沙盘（主推）**：37 节点 / 46 边三线地形战图、战争迷雾、普通矿场（X+2 补刷）、隐秘废弃矿场、第 15 回合暗夜哨塔单向侦察与 `TOWER_SHIELD_PHASE` +5 护盾、回合演播条与战后数据复盘
  - **经典竞技场（快节奏）**：10 名角色 + 2 张场外法术（神圣护符 / 隐形法术），移速截断、先制嘲讽、骑乘下马与多轮攻速博弈
- **4 档公平战术 AI**：轻松 / 标准 / 困难 / 大师，不增加任何隐藏资源或偷看暗选。
- **路线 A 奇幻美术 & 动态多声部配乐**：
  - 12 张暗金厚涂 WebP 立绘 + 像素对齐昼夜三线战图（全包总计仅 `320 KB`）
  - 零外部音频依赖 Web Audio 合成引擎：15 条战术 SFX + **5 首随战局动态切换的多声部奇幻主题曲**（支持静音、音量调节与单曲试听）
- **本地档案与离线 PWA**：自动保存战役进度、最近 20 局战绩（支持一键复制种子复现）与最多 6 套自定义阵容。

## 目录结构

```text
mvp/
├─ index.html            # 入口页面与顶栏控制
├─ manifest.json         # PWA 应用清单
├─ sw.js                 # Network-First 离线缓存 Service Worker
├─ assets/               # 路线 A 立绘（portraits/）与昼夜棋盘底图（maps/）
├─ core/                 # 零构建 UMD 内核：templates / storage / campaign / assets / audio
├─ sandbox-map.js        # 37 节点路网、昼夜周期与视野算法
├─ sandbox-engine.js     # 沙盘七阶段结算引擎与 4 档沙盘 AI
├─ sandbox-ui.js         # 多层立体 SVG 战棋视图、演播条与战后复盘
├─ game.js               # 经典竞技场引擎与 4 档竞技场 AI
├─ tutorial.js           # 悬浮交互式新手引导
├─ demo-shell.js / .css  # 主菜单、教学战役壳与图鉴/战绩/阵容档案
└─ tests/                # 8 套自动化测试套件
```

## 本地运行与测试

无需安装 npm 依赖或构建工具，直接启动任意静态 HTTP 服务即可游玩：

```powershell
python -m http.server 8123 --bind 127.0.0.1
```

运行全量自动化验收（Node.js 18+）：

```powershell
node tests/core-m1.test.js
node tests/demo-m2.test.js
node tests/demo-m3.test.js
node tests/demo-m4.test.js
node tests/ai.test.js
node tests/sandbox.test.js
node tests/rules.test.js
node tests/tutorial.test.js
```
