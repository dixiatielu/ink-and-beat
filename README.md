# 字里行间 · Ink & Beat

> 水墨 ⇄ 霓虹双境中文动态歌词 PV 演出音游 · A zero-dependency Chinese kinetic-lyric rhythm game.

![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![Canvas 2D](https://img.shields.io/badge/Renderer-Canvas%202D-C82D26?style=flat-square)
![Web Audio API](https://img.shields.io/badge/Audio-Web%20Audio%20API-2B2B2B?style=flat-square)
![Zero Dependencies](https://img.shields.io/badge/Runtime%20Deps-0-2E7D32?style=flat-square)

《字里行间 (Ink & Beat)》是一款二次元中文 V 家风格的动态歌词 PV 演出音游，基于 **Vite + TypeScript + HTML5 Canvas 2D + Web Audio API** 构建，**零运行时依赖，内置音画素材随游戏发布**。

## 核心特色

- **无固定判定线的汉字舞台**：汉字本身即音符，随纵排与横排动态排版浮现于全屏舞台，通过收缩提示圈把握时机；支持键盘（可自定义改键与双人分键）及触屏 / 鼠标 / 手写笔手势（含三声 `√` V 字滑扫）。
- **双境演化与破境 Overdrive**：水墨戏台（`ink`）与故障霓虹（`glitch`）随谱面无缝流转；蓄满「砚台墨韵」可按 `Shift` 触发持续 `10s`、`1.5×` 得分加成的**破境**，反转境界并显现隐藏「里句」；连续失误则会进入**枯墨 / 断讯**（音频低通渐闷与画面褪色 / 噪点）。
- **原创器乐曲**：三首立体声原声随游戏打包，以 Web Audio API 播放。主旋律与谱面共用一份节拍数据，支持 `入门` / `标准` / `大师` 三档难度。
- **一局一幅长卷 & PV 录像**：结算自动将本局落印排布为传统右起左行手卷，附笔力判词与可自定义落款朱砂印章，支持一键导出 PNG 长卷与 `MediaRecorder` PV 录像（优先 WebM，并按浏览器支持回退 MP4）。

## 内置曲目

点击选曲列表中的曲目即可试听一遍副歌，再点同一首会从副歌开头重播。曲绘旁的按钮可随时停止或重新试听，正式演奏从曲首开始。

| 曲目 | ID | BPM | 时长 | 初始境界 | 风格与特色 |
| --- | --- | --- | --- | --- | --- |
| **《墨刃惊鸿》** | `moren` | 128 | 46.0s | 水墨 (`ink`) | 筝与长笛交替领奏，副歌有「守 / 破」四小节择字分歧 |
| **《赤霞戏梦》** | `chixia` | 112 | 52.5s | 水墨 (`ink`) | 钢琴三连音与弦乐，主打戏腔滑调、平仄、折笔长按与「留梦 / 惊醒」双人联句 |
| **《赛博残卷》** | `saibo` | 142 | 41.6s | 故障 (`glitch`) | 合成器、切分低音与碎拍，主打三部拆字、勘误净化、重叠长按与「覆写 / 归墨」分歧 |

可以直接试听 [墨刃惊鸿](public/music/moren.mp3)、[赤霞戏梦](public/music/chixia.mp3) 和 [赛博残卷](public/music/saibo.mp3)。[音乐制作说明](music/README.md) 包含乐谱、采样来源与重新渲染的方法。

## 快速启动

需要本地已安装 Node.js 与 npm。

```bash
# 克隆仓库并进入目录
git clone https://github.com/dixiatielu/ink-and-beat.git
cd ink-and-beat

# 安装依赖并启动开发服务器（默认 http://localhost:5173）
npm install && npm run dev
```

常用脚本：

```bash
npm run dev        # 启动 Vite 开发服务器
npm run typecheck  # 执行 TypeScript 严格类型检查
npm run build      # 类型检查并构建生产包
npm run preview    # 预览生产构建产物
```

> 提示：在 URL 后附加 `?autoplay=1` 可启用自动演奏模式；主界面内置 9 节全机制互动「新手教程」。

## 游玩模式

| 模式 | ID | 说明 |
| --- | --- | --- |
| **单人** | `solo` | 完整演奏单首内置曲目或本地导入曲目。 |
| **飞花令** | `medley` | 从三首内置曲中无缝切片拼接（约 1 分钟，`180ms` 淡入淡出），命中含当日 / 所选令字（风、月、刃、墨、光、夜、花、水、霜、心）或同偏旁 / 意象的音符享额外加分与鎏金光环。 |
| **双人联句** | `coop` | 本机同屏双人分句 / 合奏：P1 青墨（左侧键位 `A/F/D/G/Space` + `WASD`），P2 朱砂（右侧键位 `J/K/L/Enter` + 方向键），合字 / 连打为合奏。 |
| **斗诗对战** | `duel` | 支持**跨标签页零服务器**（`BroadcastChannel`）及可选 **WebSocket** 房间同步；抢夺「争词夺魁」窗口可向对手施加边缘墨污 / 故障干扰并实时比拼得分。 |

## 笔法 / 印章修改器

主界面左侧可自由组合多枚朱砂印章（倍率自动叠加）：

| ID | 名称 | 倍率 | 效果 |
| --- | --- | --- | --- |
| `kuangcao` | 狂草 | `1.25×` | 音乐与谱面同步加速至 `1.25×`，缩圈略快（`0.9×`） |
| `mangxie` | 盲写 | `1.20×` | 缩圈在临近判定点时渐隐（Hidden） |
| `feihong` | 飞鸿 | `1.15×` | 曲速不变，缩圈时间缩短至 `0.72×` |
| `yanshi` | 严师 | `1.20×` | 判定收紧至 `±30 / ±65 / ±100 ms`，且 `GOOD` 断连 |
| `jinghua` | 镜花 | `1.05×` | 舞台水平镜像反转（`x → 1 - x`），文字保持正向 |
| `qiaoyun` | 敲韵 | `1.05×` | 词眼显示拼音声母徽标，支持直接按下首字母 `A–Z` 命中 |
| `wushuang` | 无双词眼 | `1.25×` | 将更多已校准声调的常规字升级为平仄词眼 |
| `yizhichan` | 一指禅 | `0.60×` | 单手简化：声调、合字、拆字、勘误等可用基础键触发 |

## 键位与手势操作

支持在**「改键设置」**弹窗中切换 4 套预设（`标准 · Standard`、`分指 · Split（推荐）`、`左调右击 · WASD`、`单手 · 一指禅`），并自由绑定单人及双人键位（持久化至 `localStorage`）：

| 默认按键（标准） | 功能 |
| --- | --- |
| `D` / `F`（左）、`J` / `K`（右） | 落印、行草、连打、拆字、合字、择字分歧 |
| `Space` | 重音爆发、勘误净化、蓄力连打 |
| `→` / `D`（一声）、`↑` / `W`（二声）、`←` / `A`（三声）、`↓` / `S`（四声） | 四声词眼、平仄、戏腔滑调、折笔 |
| `Shift` | 砚台满墨时触发**破境 Overdrive** |
| `ESC` / `R` | 暂停与继续 / 一键重开（`敲韵` 游玩中 `R` 自动让位给声母输入） |

触屏 / 鼠标 / 手写笔支持：轻触（左右区分）、双指同按（合字）、按住拖拽（行草 / 顿笔）、四向滑扫（声调，三声支持 `√` V 字折返手势）、快速长划（斩击 / 勘误）。

## 12 类音符与判定

| 类型 | 名称 | 说明 |
| --- | --- | --- |
| `tap` | 落印 | 缩圈重合时按下基础键（重音按 `Space`） |
| `hold` | 行草 | 持续按住沿曲线滑至尾端；支持中途 `bends` 折笔方向轻弹、`releaseTip` 收笔与重叠轨迹 |
| `mash` | 连打 | 快速交替连击；支持 `chargeSeq` 模式（按住 `Space` 顺序点亮多字） |
| `tone` | 四声词眼 | 按对应普通话声调方向键，`2×` 得分与 `+2` 连击 |
| `fuse` | 合字 | 部件向中心聚拢，在 `120ms` 内同时按下对应和弦键（左右 `lr` / 上下 `tb` / 三部 `tri`） |
| `split` | 拆字 | 按顺序依次击打劈开字形（如 `F → J` 或 `F → J → Space`） |
| `charge` | 顿笔 | 判定前提前按住蘸墨蓄力（默认 `300ms`），在判定点松手落印 |
| `gliss` | 戏腔滑调 | 按 `toneSeq` 顺序连扫多个声调方向 |
| `pingze` | 平仄 | 平声按 `→` / `↑`，仄声按 `←` / `↓` |
| `corrupt` | 勘误字 | 按 `Space`（或重音 / 斩击）净化错乱乱码字 |
| `rest` | 留白 | 判定窗口内**切勿按键**，避让成功获 `PERFECT` |
| `choice` | 择字分歧 | 按左 / 右键选择左右分支，切换后续短段谱面与主题 |

标准判定窗口：`PERFECT ±45ms`、`GREAT ±90ms`、`GOOD ±135ms`、`MISS > 135ms`（准确度权重 `1.0 / 0.7 / 0.4 / 0`，评级 `S ≥ 95% / A ≥ 85% / B ≥ 70% / C < 70%`）。

## 本地导入与「吟诵录谱」编辑器

- **本地导入**：支持本地音频（`.mp3` / `.wav` / `.ogg`）搭配 **LRC / 逐字 eLRC / 网易云 YRC / QQ 音乐 QRC**（自动跳过多音字以保证声调准确，内置 3,993 字校准词典与 498 字拆字表）；勾选**「离线节拍/副歌起音吸附」**可通过 `analyzeAudioBuffer` 自动吸附起音与识别副歌切换点；亦支持直接拖入 / 导入 `.inkchart.json` 自定义谱面（若谱面含 `synthTrackId` 可免选本地音频直接试玩）。
- **吟诵录谱**：点击主界面「吟诵录谱」进入可视化编辑器，粘贴歌词生成待录字符队列，播放时按 `F` / `J` 敲击落印（长按 `> 220ms` 自动转为行草曲线）、`Space` 重音 / 勘误、方向键四声 / 滑调、`T` 插入主题切换、`Backspace` 撤销；支持 `1× / 0.75×` 变速、拖动预览微调坐标、属性面板精修、导入 / 导出 `.inkchart.json` 及一键试玩（全部经 `validateChart` 校验，`version: 1` 向下兼容）。

## 项目目录结构

```text
.
├── README.md           # 项目说明文档
├── music/              # 乐谱、音源清单与离线制作脚本
├── public/music/       # 内置立体声 MP3
├── index.html          # 入口页面（内联朱砂印章 SVG 图标）
├── package.json        # 脚本与开发依赖（零运行时依赖）
├── tsconfig.json       # TypeScript 严格模式配置
├── vite.config.ts      # Vite 构建配置
└── src/
    ├── main.ts         # 应用挂载入口
    ├── app.ts          # 状态流转、主循环与全模块编排
    ├── style.css       # 双主题 CSS Token 与界面样式
    ├── editor.css      # 吟诵录谱编辑器独立样式
    ├── audio/          # 时钟（支持变速）、曲目加载、教程合成、双主题 SFX、离线节拍分析、PV 录像、串烧拼接
    ├── chart/          # 谱面契约/校验/路径、汉字声调拆字词典、多格式歌词解析、自动编谱、内置三曲与飞花令串烧
    ├── engine/         # 判定引擎、动态输入、改键预设与持久化、触控手势、BroadcastChannel/WebSocket 联机
    ├── render/         # 双主题配色、背景、粒子、字效宏、12 类音符、舞台渲染器与长卷 PNG 生成器
    └── ui/             # 主界面、HUD、暂停、结算、新手教程、改键弹窗、联机弹窗与吟诵录谱编辑器
```

## 技术栈与运行环境

- **构建与语言**：Vite 6、TypeScript 5.7（严格模式），无任何运行时第三方依赖。
- **浏览器要求**：支持 HTML5 Canvas 2D 与 Web Audio API 的现代桌面 / 移动浏览器；PV 录像依赖 `MediaRecorder` 编解码支持，同机跨标签页斗诗依赖同源 `BroadcastChannel`。
