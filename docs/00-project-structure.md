# 拾知 · AI 知识卡片 —— 项目结构与文件职责

> 最后更新：2026-11-28
> 维护约定：**每次改动都要在 `docs/changes/` 下新增一份变更文档**，并在本文件里同步目录树。

---

## 1. 这个项目是干什么的

一个 **Notion 风格**的单页应用演示：用户对着麦克风说一段刚学到的知识，AI 把它整理成一张结构化知识卡片（定义 / 类比 / 公式 / 要点 / 补充），再用三个滑块实时改写卡片的「专业深度 / 趣味程度 / 篇幅长短」。

- 前端：纯静态 HTML + CSS + 原生 JS，**没有构建步骤**，双击 `index.html` 就能看。
- 后端：`server/` 下一个**零依赖 Node 服务**（Node ≥ 20.12），负责收音频 → 语音识别 → 调大模型 → 存卡片。没配 API Key 时自动返回演示数据，整条链路照样跑通。
- 目前前端**还没接后端**：录音与卡片生成都是前端模拟的（见第 6 节）。

---

## 2. 目录树

```
voice-knowledge-card/
├── index.html                     # 唯一页面：结构骨架（导航 / 录音区 / 卡片 / 滑块 / 遮罩）
├── package.json                   # 只声明 start/dev 两个脚本和 Node 版本，无任何依赖
├── .env.example                   # 环境变量模板：ASR / LLM 的 Key、模型、端口
├── .gitignore                     # 忽略 node_modules/.env/uploads/data
├── notion-style-ui-prompt.md      # 设计约束（给 AI 的风格提示词，也是本项目的审美底线）
│
├── css/                           # 样式按「功能板块」拆分，加载顺序 = 图层优先级
│   ├── base.css                   # 设计变量（颜色/圆角/阴影）+ 全局重置 + 拖拽手柄
│   ├── layout.css                 # 整体布局：左导航 + 右侧内容区、顶栏、占位页
│   ├── sidebar.css                # 左侧导航栏、最近卡片、底部用户信息、抽屉遮罩
│   ├── recorder.css               # 录音区 + 果冻「鹅卵石」录音按钮（本次改动重点）
│   ├── overlay.css                # 解析遮罩（转圈进度）+ Toast 提示
│   ├── card.css                   # 知识卡片本体（Notion 文档页风格）
│   ├── controls.css               # 三个滑块的样式与刻度
│   └── responsive.css             # 宽屏两栏 / 手机端抽屉与汉堡按钮
│
├── js/                            # 原生脚本，按依赖顺序加载，共享同一个全局作用域
│   ├── data.js                    # 模拟数据：转写文本、三档标签、卡片各档位文案
│   ├── utils.js                   # 工具：$ / screen / sleep / toast / toBand
│   ├── pebble.js                  # 【本轮新增】录音按钮的按压缩放 + 涟漪 + 合成轻触音
│   ├── recorder.js                # 录音状态机：开始/停止、波形、计时（目前为演示逻辑）
│   ├── parser.js                  # 「说完了」→ 解析遮罩 → 生成卡片（目前 sleep 模拟）
│   ├── card.js                    # 卡片渲染：逐字打印、按档位切换内容、高度过渡、重置
│   ├── controls.js                # 三个滑块 → 档位 → 重新渲染卡片
│   └── nav.js                     # 导航切换、手机端抽屉、Esc 关闭
│
├── server/                        # 可选后端（前端目前没调用它）
│   ├── server.js                  # HTTP 入口：路由 + 静态文件（白名单 + Range）
│   ├── config.js                  # 读 .env，导出端口/目录/音频格式/ASR/LLM 配置
│   ├── lib/
│   │   ├── http-error.js          # 带状态码的 HttpError
│   │   └── multipart.js           # 零依赖 multipart/form-data 解析（借 Web FormData）
│   └── services/
│       ├── pipeline.js            # 核心流水线：校验 → 落盘 → ASR → 生成卡片 → 入库
│       ├── asr.js                 # 调 OpenAI 兼容的 /audio/transcriptions
│       ├── card-generator.js      # 提示词 + 调 /chat/completions + 结果清洗（防 XSS）
│       ├── storage.js             # 音频落盘、cards.json 读写（写操作串行化）
│       └── mock.js                # 没配 Key 时的演示转写与演示卡片
│
└── docs/                          # 项目文档（本轮新增）
    ├── 00-project-structure.md    # 本文件：目录与职责
    ├── 03-recording-and-python.md # 录音链路怎么实现、哪些能用 Python 写
    └── changes/
        └── 2026-11-28-pebble-record-button.md  # 本轮改动明细
```

> 运行时才会出现、已被 git 忽略：`uploads/`（录音文件）、`data/cards.json`（卡片数据）、`node_modules/`、`.env`。

---

## 3. 每个文件具体负责什么

### 3.1 页面与样式

| 文件 | 负责 | 什么时候会改它 |
|---|---|---|
| `index.html` | 全部 DOM 结构、CSS/JS 引入顺序 | 加页面、改结构 |
| `css/base.css` | `:root` 里的设计变量、`body` 字体、`button` 重置、`.drag-handle` | 改配色 / 圆角 / 阴影体系 |
| `css/layout.css` | `.app` 的 flex 布局、顶栏、`main` 滚动区、占位页 | 改整体框架 |
| `css/sidebar.css` | 品牌区、新建按钮、导航项、最近卡片、抽屉遮罩 | 改导航 |
| `css/recorder.css` | 录音区、录音按钮、波形、计时、说完了按钮 | 改录音交互（本轮重点） |
| `css/overlay.css` | 解析遮罩、进度条、Toast | 改加载态 |
| `css/card.css` | 卡片标题、标签、引用块、要点列表、底部 chip | 改卡片排版 |
| `css/controls.css` | 滑块轨道 / 填充 / 刻度 | 改调节面板 |
| `css/responsive.css` | ≥1100px 两栏；≤860px 抽屉 + 汉堡 | 改适配 |

### 3.2 脚本（按加载顺序，后者依赖前者）

| 文件 | 提供 | 依赖 |
|---|---|---|
| `data.js` | `TRANSCRIPT`、`LABELS`、`CONTENT` | 无 |
| `utils.js` | `$`、`screen`、`toBand`、`sleep`、`toast` | 无 |
| `pebble.js` | 录音按钮的按压/涟漪/音效（IIFE，不污染全局） | `$` |
| `recorder.js` | `startListening()`、`stopListening()`、`bars`、`timers` | `$`、`screen` |
| `parser.js` | `finish()`：停止录音 → 遮罩 → `showCard()` | `stopListening`、`showCard`、`sleep` |
| `card.js` | `showCard()`、`typewriter()`、`renderAll()`、`setSlot()`、`withHeight()`、重置按钮 | `state`、`LABELS`、`CONTENT` |
| `controls.js` | `state`、`paintSlider()`、滑块监听、首次渲染 | `toBand`、`LABELS`、`renderAll` |
| `nav.js` | `goPage()`、抽屉开关 | `stopListening`、`showCard` |

> 这些是**经典脚本**（不是 ES Module），共享同一个全局作用域。所以顺序不能乱：
> `data → utils → pebble → recorder → parser → card → controls → nav`。
> 例如 `controls.js` 末尾直接调用 `renderAll(false)`，而 `renderAll` 定义在 `card.js` 里，因此 `card.js` 必须在前。

### 3.3 后端（当前未被前端调用）

| 文件 | 负责 |
|---|---|
| `server.js` | 路由分发；静态文件只开放 `index.html`、`css/`、`js/`、`uploads/`，支持 Range 以便音频拖动 |
| `config.js` | 读 `.env`；定义上传目录、25MB 上限、支持的音频格式、ASR/LLM 配置 |
| `services/pipeline.js` | `processAudio()`：校验 → 存盘 → 转写 → 生成卡片 → 入库；失败时删掉孤儿音频 |
| `services/asr.js` | 把音频 POST 到 OpenAI 兼容的转写接口；没配 Key 返回演示文本 |
| `services/card-generator.js` | 系统提示词、调用大模型、清洗 HTML（只允许 `<b>`/`<br>`）、补齐缺失档位 |
| `services/storage.js` | 音频写盘、`cards.json` 增删查；写操作排队串行，先写临时文件再 rename |
| `services/mock.js` | 演示用的转写文本和卡片 |
| `lib/multipart.js` | 手写 multipart 解析：读 body（带大小上限）→ 交给内置 `Request.formData()` |
| `lib/http-error.js` | `HttpError(status, message)` |

---

## 4. 页面加载与渲染顺序

```
浏览器解析 index.html
  ├─ 依次加载 8 个 CSS（base → layout → sidebar → recorder → overlay → card → controls → responsive）
  └─ 依次执行 8 个 JS
       ├─ utils.js 定义 $ / screen
       ├─ pebble.js 给 #micBtn 绑指针/键盘/音效
       ├─ recorder.js 生成 28 根波形柱，绑点击
       ├─ controls.js 读三个滑块 → paintSlider → renderAll(false) 首屏渲染
       └─ nav.js 绑定导航
```

首屏默认显示「录入知识」：中间一颗录音按钮。点击后进入 `.listening`（红色按钮 + 波形 + 计时 + 说完了）。

---

## 5. 设计约束（改样式前必读）

来自 `notion-style-ui-prompt.md`：

- ❌ 禁止渐变背景、大圆角（rounded-2xl/3xl）、重阴影、鲜艳色、过度动效
- ✅ 米色底 `#f7f6f3`、白卡片、细边框 `#e5e7eb`、小圆角 6–8px、轻柔阴影
- ✅ hover 只做 ~5% 的底色变化（`#f7f6f3 → #efedea`），active 加深到 `#e3e1db`
- ✅ 拖拽手柄 `⋮⋮` 默认透明，hover 才出现

**唯一例外**：录音按钮（`.pebble`）是刻意做的「果冻/鹅卵石」交互，有压扁回弹和轻触音，这是用户明确要求的。以后新增动效前先确认是否要打破这条约束。

---

## 6. 数据流：现在 vs 目标

### 现在（纯前端模拟）

```
点击麦克风
  → recorder.js: screen.classList.add('listening')
  → setInterval 随机改 28 根柱子高度 + 每秒更新计时
点击「说完了」/ 再次点击按钮
  → parser.js finish()
  → 遮罩 4 步文案，每步 550ms（sleep 假装在识别）
  → card.js showCard()：卡片入场 + 转写逐字打印
  → 滑块改动 → controls.js → renderAll() 换文案
```

**注意：没有真正采集音频。** 没有 `getUserMedia`，没有 `MediaRecorder`，麦克风权限压根没申请。

### 目标（接后端）

```
MediaRecorder 采集 webm/opus
  → POST /api/audio (multipart: audio, source=record)
  → server/services/pipeline.js
       ├─ asr.js      → 转写文本
       └─ card-generator.js → 卡片 JSON
  → 返回 { id, transcript, card, audio }
  → 前端用真实 card 渲染（替换 data.js 里的模拟数据）
```

---

## 7. 怎么跑

| 方式 | 命令 | 说明 |
|---|---|---|
| 只看界面 | 直接双击 `index.html` | `file://` 可用；但**真录音在 `file://` 下会被浏览器拒绝** |
| 带后端 | `npm start`（= `node server/server.js`） | 默认 http://localhost:3000，静态页 + API 同源 |
| 开发热重载 | `npm run dev` | `node --watch` |

配置：复制 `.env.example` 为 `.env`，填 `OPENAI_API_KEY` 或分开填 `ASR_*` / `LLM_*`；不填就走演示数据。

---

## 8. 变更记录索引

| 日期 | 文档 | 摘要 |
|---|---|---|
| 2026-11-28 | `docs/changes/2026-11-28-pebble-record-button.md` | 录音按钮改为果冻鹅卵石：压扁回弹、轻触音、呼吸光晕、录音态图标切换 |
