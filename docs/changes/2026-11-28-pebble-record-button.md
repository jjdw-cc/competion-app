# 变更文档 · 录音按钮「果冻鹅卵石」化

- **日期**：2026-11-28
- **项目**：`C:\Users\27497\.gemini\antigravity\scratch\voice-knowledge-card`
- **类型**：交互 + 视觉改造（录音按钮）
- **涉及文件**：`index.html`、`css/recorder.css`、`js/recorder.js`、`js/pebble.js`（新增）
- **回滚方式**：删掉 `js/pebble.js`、还原 `index.html` 的 `.mic-wrap` 块与脚本引用、`git checkout css/recorder.css js/recorder.js`（本目录暂无 git，按本文第 9 节手动还原）

---

## 1. 背景

原需求（Antigravity 会话里的原话）：

> https://www.reactbits.dev/tools/sound-lab#sound=pebble
> 把录音按钮改为这个样式

查证结果：

- ReactBits **Sound Lab 是一个声音库**，不是按钮皮肤库。
- 其中 `Pebble` 是一条 **327ms 的声音**，官方描述：*"A soft, rounded tap for primary buttons."*
- 所以「这个样式」被拆成两件事一起实现：
  1. **视觉**：一颗软、圆、有体积感的鹅卵石按钮，按下去会压扁、松手回弹；
  2. **听觉**：按下去有一记短促柔软的「嗒」，用 Web Audio 现场合成，不依赖任何音频文件。

设计约束：项目整体是 Notion 风格（禁渐变、禁大圆角、动效克制）。这次是**用户明确要求的例外**，但只把动效限制在这一个按钮上，其他部分一行没动。

---

## 2. 改动总览

| 文件 | 改动 | 性质 |
|---|---|---|
| `index.html` | 重写 `.mic-wrap` 内部结构；新增 `<script src="js/pebble.js">` | 结构 |
| `css/recorder.css` | 删除旧 `.mic` 规则，新增 190 行「鹅卵石」样式 | 样式 |
| `js/pebble.js` | **新增文件**：按压、键盘、涟漪、合成音 | 交互 |
| `js/recorder.js` | 开始/结束录音时同步 `aria-pressed` 与 `aria-label` | 无障碍 |

---

## 3. `index.html`：结构变化

### 改前

```html
<div class="mic-wrap" id="micWrap">
  <button class="mic" id="micBtn" type="button" aria-label="开始录音">
    <svg viewBox="0 0 24 24" ...>
      <rect x="9" y="3" width="6" height="11" rx="3"/>
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>
    </svg>
  </button>
</div>
```

### 改后（约 102–116 行）

```html
<div class="mic-wrap" id="micWrap">
  <!-- ① 两层光晕：录音时从石头边缘向外扩散，形成呼吸感 -->
  <span class="pebble-halo" aria-hidden="true"></span>
  <span class="pebble-halo pebble-halo-2" aria-hidden="true"></span>

  <!-- ② 按钮本体：.mic 保留旧语义，.pebble 是新皮肤 -->
  <button class="mic pebble" id="micBtn" type="button"
          aria-label="开始录音" aria-pressed="false">
    <!-- ③ 顶部高光：一团模糊的白，负责"鼓起来"的体积感 -->
    <span class="pebble-shine" aria-hidden="true"></span>
    <!-- ④ 图标层：麦克风 ⇄ 停止方块，用透明度交叉淡入 -->
    <span class="pebble-face">
      <svg class="ico-mic"  ...>…麦克风…</svg>
      <svg class="ico-stop" ...><rect x="7.5" y="7.5" width="9" height="9" rx="2.2"/></svg>
    </span>
  </button>
</div>
```

### 为什么要这四层

| 层 | 作用 | 为什么不能省 |
|---|---|---|
| `.pebble-halo` ×2 | 录音时的双环脉冲 | 按钮本体不能一直动（会让点击区域不稳定），呼吸只能交给外圈 |
| `.pebble-shine` | 左上角白色模糊椭圆 | 没有渐变的前提下，这是最便宜的「球面受光」做法 |
| `.pebble-face` | 承载两个 SVG，`grid` 叠在同一格 | 两图标叠放才能在 180ms 内交叉淡入淡出，不会产生布局跳动 |
| `aria-pressed` | 告诉读屏软件「现在是否在录」 | 这个按钮是 toggle 语义，不是普通按钮 |

脚本引用同步加在 `utils.js` 之后：

```html
<script src="js/data.js"></script>
<script src="js/utils.js"></script>
<script src="js/pebble.js"></script>   <!-- 新增：依赖 utils.js 的 $ -->
<script src="js/recorder.js"></script>
...
```

---

## 4. `css/recorder.css`：样式逐块说明

旧规则全部删除（`.mic`、`.mic:hover`、`.listening .mic` 等共 7 条）。新结构如下。

### 4.1 `.mic-wrap`（舞台）

```css
.mic-wrap {
  position: relative;
  width: 132px; height: 132px;   /* 比石头大一圈，给光晕留空间 */
  display: grid; place-items: center;
  isolation: isolate;            /* 独立层叠上下文，光晕不会盖到别的元素 */
}
```

### 4.2 `.pebble-halo`（呼吸环）

```css
.pebble-halo {
  position: absolute; inset: 0; margin: auto;
  width: 120px; height: 106px;              /* 与石头同尺寸，才能"从边缘长出" */
  border-radius: 50%;
  border: 1px solid rgba(235, 87, 87, .34); /* 只画 1px 细环，不用填充 → 克制 */
  opacity: 0;
  z-index: 0;                                /* 在石头下面 */
}

.listening .pebble-halo        { animation: pebble-halo 3s cubic-bezier(.2,.6,.3,1) infinite; }
.listening .pebble-halo-2      { animation-delay: 1.5s; }   /* 错峰半周期，双环接力 */

@keyframes pebble-halo {
  0%   { opacity: .7; transform: scale(1);   }
  70%  { opacity: 0;  transform: scale(1.3); }
  100% { opacity: 0;  transform: scale(1.3); }
}
```

> 关键教训：一开始把 `inset: 14px`（104px 环），结果环比 120px 的石头还小，被石头完全挡住，只在上下露出一条弧——看起来像"边框重影"。改成与石头同尺寸后才是正常的扩散。

### 4.3 `.mic.pebble`（石头本体）

```css
.mic.pebble {
  position: relative; z-index: 2;
  width: 120px; height: 106px;          /* 略扁 → 更像石头，不像按钮 */
  padding: 0;
  overflow: hidden;                     /* 让涟漪被裁在石头内部 */
  border: 1px solid #e9e6e0;
  border-radius: 48% 52% 46% 54% / 54% 50% 50% 46%;  /* 四个角半径都不同 → 有机形状 */
  background: #f4f2ee;                  /* 暖灰，比卡片白稍深一点才有"实体"感 */

  /* 四层阴影叠出体积： */
  box-shadow:
    0 1px 0 rgba(255,255,255,.95) inset,        /* ① 顶部 1px 白：边缘受光 */
    0 -12px 18px -12px rgba(55,53,47,.22) inset,/* ② 底部内阴影：收进去的"肚子" */
    0 16px 30px -14px rgba(55,53,47,.26),       /* ③ 大范围外投影：落在纸面的影子 */
    0 3px 8px -5px rgba(55,53,47,.14);          /* ④ 近处小投影：接触感 */

  transition:
    transform 340ms cubic-bezier(.2, 1.5, .36, 1),      /* 回弹（y 超 1 → 过冲） */
    border-radius 340ms cubic-bezier(.2, 1.5, .36, 1),  /* 形状也跟着弹 */
    box-shadow 340ms ease,
    background-color 220ms ease,
    border-color 220ms ease;

  will-change: transform;
  touch-action: manipulation;            /* 手机上避免双击缩放 */
  user-select: none;
}
```

### 4.4 三个状态

| 状态 | 选择器 | 效果 |
|---|---|---|
| 悬停 | `@media (hover:hover) .mic.pebble:hover` | 上浮 2px、放大 1.5%、底色变深一档 |
| 按下 | `.is-pressing` / `:active` | `translateY(2px) scale(.94,.88)`，圆角变形，阴影收紧，时长降到 **110ms**（按下去要跟手） |
| 松开 | 移除类名 | 回到 340ms 的弹性曲线 → 自动过冲回弹 |
| 键盘聚焦 | `:focus-visible` | 2px 蓝色 outline，offset 4px（不用 box-shadow，避免覆盖四层阴影） |

```css
.mic.pebble.is-pressing,
.mic.pebble:active {
  transform: translateY(2px) scale(0.94, 0.88);       /* 压扁：横向收 6%、纵向收 12% */
  border-radius: 55% 45% 47% 53% / 45% 55% 45% 55%;   /* 变形方向与压下一致 */
  box-shadow:
    0 1px 0 rgba(255,255,255,.6) inset,
    0 -6px 12px -10px rgba(55,53,47,.2) inset,
    0 6px 12px -9px rgba(55,53,47,.2),
    0 1px 3px -2px rgba(55,53,47,.1);
  transition-duration: 110ms;
}
```

### 4.5 图标交叉淡入

```css
.pebble-face      { display: grid; place-items: center; width: 100%; height: 100%; }
.pebble-face svg  { grid-area: 1 / 1; width: 33px; height: 33px; }  /* 同一格叠放 */

.ico-stop              { opacity: 0; transform: scale(.55); }
.listening .ico-mic    { opacity: 0; transform: scale(.55); }
.listening .ico-stop   { opacity: 1; transform: scale(1);   }
```

### 4.6 按压涟漪

```css
.pebble-ripple {
  position: absolute; z-index: 1;      /* 在图标（z=2）下面，不糊住麦克风 */
  width: 10px; height: 10px;
  margin: -5px 0 0 -5px;               /* 让圆心对准点击坐标 */
  border-radius: 50%;
  background: rgba(55,53,47,.14);
  filter: blur(7px);                   /* 硬边圆太像 Material ripple，模糊后像"压出的凹痕" */
  animation: pebble-ripple 560ms ease-out forwards;
}

@keyframes pebble-ripple {
  from { transform: scale(.8); opacity: .7; }
  to   { transform: scale(7);  opacity: 0;  }
}
```

### 4.7 录音态

```css
.listening .mic.pebble {
  background: #fdeeee;                       /* 暖红底 */
  border-color: rgba(235, 87, 87, .38);
  color: var(--red);
  box-shadow: …红色系四层阴影…;              /* 内阴影加粗到 20px，红球更"饱" */
}
.listening .pebble-shine { opacity: .7; }    /* 高光减弱，避免发亮 */
```

> **这里原本还有 `animation: pebble-breathe`（scale 1 → 1.035 循环）。后来删掉了。**
> 原因：按钮一直在缩放 ⇒ `getBoundingClientRect()` 每帧都在变 ⇒ 自动化工具判定 "element is not stable" 永远点不中；对真人来说也是个一直在躲的靶子。呼吸改由外层光晕承担，按钮本体保持静止。

---

## 5. `js/pebble.js`：交互逐块说明（新增，约 120 行）

整体是一个 **IIFE**，不往全局挂任何东西。

### 5.1 按压 / 松开

```js
const btn = $('micBtn');
if (!btn) return;                         // 页面没这个按钮就直接退出，不报错

const press   = () => btn.classList.add('is-pressing');
const release = () => btn.classList.remove('is-pressing');

btn.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;  // 只响应左键
  press();
});

['pointerup', 'pointercancel', 'pointerleave'].forEach(t =>
  btn.addEventListener(t, release)
);
```

为什么要监听三种结束事件：

- `pointerup` —— 正常松手；
- `pointercancel` —— 手指被系统手势/来电打断；
- `pointerleave` —— 按下后拖出按钮，此时不会再触发 click，必须立刻复位，否则按钮会永远停在压扁状态。

### 5.2 键盘

```js
btn.addEventListener('keydown', e => {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  if (e.repeat) return;                   // 长按不连发音效
  press();
  tap();                                  // 键盘也该有声音，否则体验不一致
});
btn.addEventListener('keyup', release);
btn.addEventListener('blur', release);    // 焦点被 Tab 走时复位
```

### 5.3 涟漪

```js
btn.addEventListener('pointerdown', e => {
  if (reduced.matches) return;            // 用户勾了"减少动态效果"就不放涟漪
  const rect = btn.getBoundingClientRect();
  const ripple = document.createElement('span');
  ripple.className = 'pebble-ripple';
  ripple.style.left = (e.clientX - rect.left) + 'px';  // 转成按钮内坐标
  ripple.style.top  = (e.clientY - rect.top)  + 'px';
  ripple.addEventListener('animationend', () => ripple.remove());  // 用完即删，不留垃圾节点
  btn.appendChild(ripple);
});
```

### 5.4 合成音（核心）

音频上下文**懒创建**：第一次按下才 `new AudioContext()`。浏览器要求音频必须由用户手势启动，点击正好满足。

信号链：

```
Oscillator(sine, 300→120Hz, 200ms)
        └→ Gain(0.12, 6ms 起音 / 170ms 衰减)
              └→ Lowpass(820Hz, Q0.7)
                    └→ destination        ← "软低频"主体

Noise(80ms, 指数淡出)
        └→ Bandpass(1900Hz, Q1.1)
              └→ Gain(0.05, 4ms 起音 / 55ms 衰减)
                    └→ destination        ← "指尖"的空气感
```

```js
function tap() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;

    // —— 主体：一声快速下滑的软低频 ——
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(300, t);
    body.frequency.exponentialRampToValueAtTime(120, t + 0.085);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, t);                       // 不能传 0，指数曲线不接受
    bodyGain.gain.exponentialRampToValueAtTime(0.12, t + 0.006);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 820;

    body.connect(bodyGain).connect(lowpass).connect(ctx.destination);
    body.start(t); body.stop(t + 0.2);

    // —— 指尖：50ms 的带通噪声 ——
    const click = ctx.createBufferSource();
    click.buffer = noiseBuffer();          // 80ms 白噪声，已做平方淡出
    …
  } catch (err) {
    /* 音频不可用（老浏览器 / 被策略拦截）时静默降级，绝不影响录音流程 */
  }
}
```

参数含义：

| 参数 | 值 | 为什么 |
|---|---|---|
| 起始频率 | 300 Hz | 太低会闷，太高会"嗒"得像鼠标 |
| 终止频率 | 120 Hz | 85ms 内下滑，制造"软"的下坠感 |
| 主体音量 | 0.12 | 刚好能听见，不吵 |
| 低通 | 820 Hz | 砍掉高频毛刺，只剩圆润的"咚" |
| 噪声带通 | 1900 Hz, Q1.1 | 模拟指尖接触的一点点"擦" |
| 噪声音量 | 0.05 | 只是点缀 |

### 5.5 降级策略

| 场景 | 表现 |
|---|---|
| 不支持 `AudioContext` | `try/catch` 吞掉，按钮照常工作 |
| 自动播放策略拦截 | 首次点击属于用户手势，正常放行；若被拦，`resume()` 会在下次点击补上 |
| `prefers-reduced-motion: reduce` | 不放涟漪；全局 CSS 也已把动画压到 0.01ms |
| 键盘长按 | `e.repeat` 直接 return，不会连环响 |

---

## 6. `js/recorder.js`：无障碍改动

```js
function startListening() {
  screen.classList.add('listening');
  $('micBtn').setAttribute('aria-pressed', 'true');   // 新增
  $('micBtn').setAttribute('aria-label', '停止录音'); // 新增
  ...
}

function stopListening() {
  ...
  $('micBtn').setAttribute('aria-pressed', 'false');
  $('micBtn').setAttribute('aria-label', '开始录音');
  ...
}
```

改动前后逻辑完全一致，只是让读屏软件知道「这个按钮现在是"停止"而不是"开始"」。

另外补了文件头注释，明确写清**当前是演示逻辑、没有真正采音**，避免后来者（或未来的 AI）误以为这里有 MediaRecorder。

---

## 7. 验证记录

| 项目 | 方法 | 结果 |
|---|---|---|
| JS 语法 | `node --check js/pebble.js` / `js/recorder.js` | 通过 |
| 静态页 | `python -m http.server 5178` + Chromium 截图 | 正常 |
| 直接打开 | `file:///…/index.html` | 正常（CSS/JS 相对路径无问题） |
| 三态外观 | 截图对比静止 / 按下 / 录音中 | 压扁与回弹可见，光晕可见 |
| 按压类名 | 派发 `pointerdown` / `pointerup` / `keydown` | `is-pressing` 正确增删 |
| 涟漪 | 检查 DOM 节点数与冻结动画帧 | 每次按下生成 1 个，动画结束自删 |
| 音频 | 包装 `AudioContext` 统计实例 | 1 个实例，`state === "running"`，采样率 48kHz |
| 完整流程 | 点麦克风 → 说完了 → 遮罩 → 卡片 → 再录一条 | 全部通过 |
| 稳定性 | 录音中再次点击按钮 | 修复前 Playwright 报 `element is not stable` 并超时；去掉按钮缩放后可正常点击 |

> 声音本身无法在无人值守环境"听"到，验证的是**音频图确实被创建并运行**；音色是否满意需要人耳确认。

---

## 8. 已知限制

1. **不是 Sound Lab 的原音**。原音由 ReactBits 的库生成，这里是用 Web Audio 按描述（soft / rounded / tap）近似合成，音色接近但不完全一致。
2. **每次按下都会响**，包括"停止录音"那一下。如果觉得吵，删掉 `pebble.js` 里 5.4 的 `tap()` 调用即可，其余交互不受影响。
3. **发声依赖用户手势**。这是浏览器策略，不是 bug；首次点击一定伴随声音，之后都正常。
4. **按钮尺寸写死 120×106**。如果以后改字号/缩放页面，需要同步调 `.mic-wrap` 的 132 和光晕的 120×106。

---

## 9. 如何还原

1. 删除 `js/pebble.js`；
2. `index.html` 把 `.mic-wrap` 内的四个 `span/svg` 结构换回单个 `<button class="mic">`，并删掉 `<script src="js/pebble.js">`；
3. `css/recorder.css` 把第 36–226 行的整段替换回：

```css
.mic-wrap { position: relative; width: 84px; height: 84px; display: grid; place-items: center; }
.mic {
  position: relative; z-index: 1; width: 76px; height: 76px;
  border-radius: var(--radius-lg); border: 1px solid var(--border);
  background: var(--bg); color: var(--text); cursor: pointer;
  display: grid; place-items: center; box-shadow: var(--shadow-sm);
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
}
.mic:hover  { background: var(--hover); }
.mic:active { background: var(--active); }
.mic svg    { width: 28px; height: 28px; }
.listening .mic { background: var(--red-bg); border-color: var(--red); color: var(--red); }
```

4. `js/recorder.js` 删掉 4 行 `setAttribute`（保留也不影响功能）。

---

## 10. 行号索引（改后）

| 内容 | 位置 |
|---|---|
| 按钮结构 | `index.html` 102–116 |
| 脚本引用 | `index.html` 220 |
| 鹅卵石样式 | `css/recorder.css` 36–226 |
| 录音态 | `css/recorder.css` 208–222 |
| 按压交互 + 音效 | `js/pebble.js` 1–120 |
| aria 同步 | `js/recorder.js` 10–11、29–30 |
