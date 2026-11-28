# 录音链路怎么实现，以及「能不能用 Python 写」

> 结论先说：**能，但要拆开写。**
> 「按下按钮、拿到麦克风数据」这一段只能在浏览器里用 JavaScript 做；
> 「把音频变成文字、再变成卡片」这一段用 Python 写不仅可行，而且比 Node 更合适。
> 你现在这个项目里，录音按钮**还没有真正采音**——所以不是"用 Python 重写"，而是"第一次真正实现"。

---

## 1. 先看清：现在的"录音"是假的

`js/recorder.js` 目前只做三件事：

```js
// 加一个 class，CSS 负责变红 + 显示波形和计时
screen.classList.add('listening');

// 每 120ms 随机改 28 根柱子的高度 —— 纯视觉，跟声音无关
timers.wave = setInterval(() => { bars.forEach(b => b.style.height = 随机 + 'px'); }, 120);

// 每秒更新一次计时文本
timers.clock = setInterval(...)
```

全文没有 `getUserMedia`、没有 `MediaRecorder`、没有麦克风权限申请。
点「说完了」后，`parser.js` 用 4 个 `sleep(550)` 假装在识别，然后直接渲染 `data.js` 里写死的光合作用卡片。

所以"核心在录音"这句话，对应到代码里其实是三件尚未存在的事：

1. 真正采集麦克风；
2. 把音频送到某个地方做语音识别；
3. 把识别结果变成卡片。

---

## 2. 把「录音」拆成 5 段，逐段判断能不能用 Python

| # | 环节 | 典型技术 | 能 Python 吗 | 说明 |
|---|---|---|---|---|
| 1 | 申请麦克风权限、采集 PCM/压缩音频 | 浏览器 `getUserMedia` + `MediaRecorder` | ❌ | 权限、设备枚举、编码都在浏览器沙箱里，Python 碰不到网页的麦克风 |
| 2 | 波形可视化 / 计时 / 音量检测 | `AnalyserNode` + `requestAnimationFrame` | ❌ | 必须在页面里实时画 |
| 3 | 上传 | `fetch` + `FormData` 或 WebSocket | ⭕ 接收端可以 | 发送端是 JS，接收端随便什么语言 |
| 4 | 语音识别 ASR | faster-whisper / FunASR / 云端 API | ✅ | **Python 生态最好**，本地离线模型基本都先支持 Python |
| 5 | 断句、降噪、重采样、格式转换 | ffmpeg / webrtcvad / silero-vad | ✅ | Python 一行调用 ffmpeg，比 Node 生态成熟 |

一句话：**"录音"里真正需要 Python 的是第 4、5 段，也就是"音频进、文字出"那部分。**

---

## 3. 三种落地方式

### 方案 A：浏览器采音 + Python 后端做识别（推荐）

```
浏览器                           Python (FastAPI)
───────                          ─────────────────
getUserMedia                     POST /api/audio
MediaRecorder  ──── webm ──────▶  存盘
AnalyserNode 画波形               faster-whisper 转写
                                       │
                                       ▼
                                  LLM 生成卡片 JSON
                                       │
       ◀──── { transcript, card } ─────┘
渲染卡片
```

- 前端改动：`recorder.js` 里加 30 行（见第 4 节）。
- 后端改动：新写一个 Python 服务，替换掉现在的 `server/`（接口形状可以完全对齐，前端几乎不用改）。
- 优点：结构清晰、ASR 可选本地或云端、Python 侧想换模型随时换。
- 缺点：多一个进程（uvicorn）。

### 方案 B：流式识别（边说边出字）

`MediaRecorder` 每 250ms 切一片 → WebSocket → Python 收流 → VAD 断句 → 流式 ASR → 实时回字幕。

- 优点：体验最好，说到一半就能看到文字。
- 缺点：**坑最多**。webm/opus 的容器头只在第一片里，后面的分片单独解不出来；要么前端定时重启 `MediaRecorder` 造完整片段，要么改用 `AudioWorklet` 直接送 PCM。工作量大概是方案 A 的 3–5 倍。

### 方案 C：纯 Python 桌面程序

`sounddevice` 录音 + `soundfile` 存 wav + `faster-whisper` 转写 + PyQt/Tkinter 界面。

- 优点：100% Python，不碰浏览器。
- 缺点：**这个网页就废了**，等于另起一个项目。除非你本来就不想要网页。

### 方案 D（最省事的临时方案）：浏览器自带语音识别

```js
const rec = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
rec.lang = 'zh-CN';
rec.onresult = e => console.log(e.results[0][0].transcript);
rec.start();
```

- 优点：五行程式，不用后端、不用 Python。
- 缺点：只有 Chrome/Edge 支持；音频要被送去厂商服务器；准确率和断句不可控；不能离线。
- 适合"先跑通演示"，不适合当核心。

---

## 4. 方案 A 的前端：把假录音换成真录音（带注释）

只需要改 `js/recorder.js` 里的 `startListening` / `stopListening`，其余 UI 不动。

```js
/* ===== 真正的录音采集 ===== */
let mediaStream = null;   // 麦克风音轨
let mediaRecorder = null; // 编码器
let chunks = [];          // 收集音频分片
let audioCtx = null;      // 只用来画波形
let analyser = null;
let rafId = 0;

async function startListening() {
  // 1) 申请麦克风。用户点过按钮，属于手势内调用，不会被拦
  mediaStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,   // 回声消除
      noiseSuppression: true,   // 降噪
      autoGainControl: true     // 自动增益
    }
  });

  // 2) 挑一个浏览器支持的编码格式
  //    Chrome/Firefox → webm/opus；Safari → mp4/aac
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/mp4';

  mediaRecorder = new MediaRecorder(mediaStream, { mimeType: mime });
  chunks = [];
  mediaRecorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };

  // 3) 断开时（点"说完了"或再次点按钮）把碎片拼成一个 Blob 上传
  mediaRecorder.onstop = async () => {
    mediaStream.getTracks().forEach(t => t.stop());   // 一定要关麦，否则浏览器标签页一直亮红点
    const blob = new Blob(chunks, { type: mime });
    await uploadAudio(blob, mime);
  };

  mediaRecorder.start(250);   // 每 250ms 吐一片，避免内存里攒一个巨大 Blob

  // 4) 真波形：从 AnalyserNode 读音量，直接驱动原来那 28 根柱子
  audioCtx = new AudioContext();
  const src = audioCtx.createMediaStreamSource(mediaStream);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 64;
  src.connect(analyser);

  const data = new Uint8Array(analyser.frequencyBinCount);
  const tick = () => {
    analyser.getByteFrequencyData(data);
    bars.forEach((b, i) => {
      const v = data[i % data.length] / 255;          // 0~1 的响度
      b.style.height = (6 + v * 26) + 'px';
    });
    rafId = requestAnimationFrame(tick);
  };
  tick();

  // 5) 原来的 UI 状态照旧
  screen.classList.add('listening');
  $('micBtn').setAttribute('aria-pressed', 'true');
  $('micBtn').setAttribute('aria-label', '停止录音');
  const start = Date.now();
  timers.clock = setInterval(() => { /* 原来的计时逻辑 */ }, 250);
}

function stopListening() {
  clearInterval(timers.clock);
  cancelAnimationFrame(rafId);
  if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop(); // 触发 onstop
  if (audioCtx) audioCtx.close();
  mediaStream = null; mediaRecorder = null; audioCtx = null; analyser = null;
  screen.classList.remove('listening');
  $('micBtn').setAttribute('aria-pressed', 'false');
  $('micBtn').setAttribute('aria-label', '开始录音');
}

/* ===== 上传并拿回卡片 ===== */
async function uploadAudio(blob, mime) {
  const form = new FormData();
  form.append('audio', blob, 'record.' + (mime.includes('mp4') ? 'm4a' : 'webm'));
  form.append('source', 'record');

  $('overlay').classList.add('show');            // 复用现有的解析遮罩
  try {
    const res = await fetch('/api/audio', { method: 'POST', body: form });
    if (!res.ok) throw new Error((await res.json()).error || res.statusText);
    const data = await res.json();
    renderCard(data.card);                        // 用后端返回的真卡片替换 data.js 的模拟数据
  } catch (err) {
    toast('识别失败：' + err.message);
  } finally {
    $('overlay').classList.remove('show');
  }
}
```

> `renderCard(card)` 需要新增：把 `card.js` 里写死的 `CONTENT` 换成参数。现在的 `renderAll()` 依赖 `state` 去挑档位，改造方式是把 `CONTENT` 变成 `let content = CONTENT`，接口返回后替换它再 `renderAll(true)`。

---

## 5. 方案 A 的后端：Python + FastAPI + faster-whisper

`requirements.txt`：

```txt
fastapi>=0.115
uvicorn[standard]>=0.30
python-multipart>=0.0.9
faster-whisper>=1.0
```

`app.py`（可直接运行的参考实现，带逐段注释）：

```python
"""拾知 · 录音转卡片后端（Python 版）
跑法：uvicorn app:app --reload --port 8000
"""
import json
import shutil
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel
from openai import OpenAI

ROOT = Path(__file__).parent
UPLOAD_DIR = ROOT / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
MAX_MB = 25

app = FastAPI(title="拾知后端")
# 前端如果用 file:// 或别的端口打开，需要 CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------- 1. 模型只加载一次，放在进程启动时 ----------
# small 大约 500MB；中文效果好一点可以用 medium，CPU 上会慢 2~3 倍
# compute_type="int8" 让 CPU 也能跑到接近实时
model = WhisperModel("small", device="cpu", compute_type="int8")

# 如果不想本地跑模型，把上面换成云端：
# client = OpenAI(base_url="https://api.siliconflow.cn/v1", api_key="...")

# ---------- 2. 转写 ----------
def transcribe(path: Path) -> str:
    segments, info = model.transcribe(
        str(path),
        language="zh",
        vad_filter=True,          # 先做静音检测，去掉了前后空白，识别更准也更快
        beam_size=5,
    )
    # segments 是生成器，必须遍历才会真正开始计算
    return "".join(s.text for s in segments).strip()

# ---------- 3. 生成卡片 ----------
SYSTEM_PROMPT = """你是「知识卡片」生成器。用户会口述一段刚学到的知识，
请输出一个 JSON 对象：{"title","tag","defs":[3条],"analogies":[null,..,..],
"formula","points":[4条],"note"}。只允许 <b> 和 <br> 两种标签。"""

def generate_card(transcript: str) -> dict:
    # 这里用任何 OpenAI 兼容的 /chat/completions 都行（DeepSeek、通义、本地 Ollama…）
    client = OpenAI()  # 读环境变量 OPENAI_API_KEY / OPENAI_BASE_URL
    resp = client.chat.completions.create(
        model="gpt-4o-mini",
        temperature=0.6,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f'以下是我口述内容的语音转写：\n"""{transcript}"""'},
        ],
    )
    return json.loads(resp.choices[0].message.content)

# ---------- 4. 接口 ----------
@app.post("/api/audio")
async def api_audio(
    audio: UploadFile = File(...),        # 表单字段必须叫 audio
    source: str = Form("record"),         # record=现场录音, upload=导入文件
):
    raw = await audio.read()

    # 4.1 校验
    if not raw:
        raise HTTPException(400, "录音文件是空的，请重新录制")
    if len(raw) > MAX_MB * 1024 * 1024:
        raise HTTPException(413, f"文件太大，最大支持 {MAX_MB}MB")

    # 4.2 落盘（保留原始后缀，ASR 靠后缀/探针判断格式）
    suffix = Path(audio.filename or "record.webm").suffix or ".webm"
    audio_id = uuid.uuid4().hex[:12]
    path = UPLOAD_DIR / f"{audio_id}{suffix}"
    path.write_bytes(raw)

    # 4.3 转写 → 卡片
    try:
        text = transcribe(path)
        if not text:
            raise HTTPException(422, "没有识别到有效语音，请靠近麦克风重录")
        card = generate_card(text)
    except HTTPException:
        path.unlink(missing_ok=True)      # 失败就清掉孤儿文件
        raise
    except Exception as exc:
        path.unlink(missing_ok=True)
        raise HTTPException(502, f"处理失败：{exc}")

    # 4.4 返回与现有前端约定的形状
    return {
        "id": audio_id,
        "source": source,
        "transcript": text,
        "card": card,
        "audio": {"url": f"/uploads/{path.name}", "size": len(raw)},
    }

@app.get("/api/health")
def health():
    return {"ok": True, "asr": "faster-whisper:small"}

@app.get("/api/cards")
def list_cards():
    # 简单版：直接读 cards.json；正式版换 SQLite
    f = ROOT / "data" / "cards.json"
    return json.loads(f.read_text("utf-8")) if f.exists() else []
```

如果只想**保留现在的 Node 服务**、只把识别搬到 Python，也可以：让 Python 单独跑在 8000 端口，Node 的 `asr.js` 改成 `fetch('http://127.0.0.1:8000/transcribe')`。两边通过 HTTP 解耦，改动最小。

---

## 6. 与现有 Node 后端的接口对照

| 现有（Node） | Python 版 | 说明 |
|---|---|---|
| `POST /api/audio` | `POST /api/audio` | 字段同名 `audio`、`source`，返回结构一致，前端不用改 |
| `GET /api/cards` | `GET /api/cards` | 列表 |
| `GET /api/cards/:id` | 同上加路由 | 单张 |
| `DELETE /api/cards/:id` | 同上加路由 | 删除 |
| `GET /api/health` | `GET /api/health` | 返回是否配置了 ASR/LLM |
| `GET /uploads/...` | `app.mount("/uploads", StaticFiles(...))` | 音频回放 |

`server/services/asr.js` 现在调的是 OpenAI 兼容的 `/audio/transcriptions`（云端）。换成 Python 的主要动机通常有三个：

1. 想**离线**：faster-whisper / FunASR 本地跑，不花钱、不怕断网；
2. 想**流式**：Node 生态里做 VAD + 流式解码很别扭；
3. 想**做音频预处理**：降噪、重采样、切片，Python 一行 `ffmpeg`。

如果这三条都不需要，那继续用现有 Node + 云端 ASR 最省事，没必要上 Python。

---

## 7. 建议的落地顺序

1. **先让真录音跑起来**：按第 4 节改 `recorder.js`，后端先不接，直接在 `onstop` 里 `new Audio(URL.createObjectURL(blob)).play()` 验证录到了声音。
2. **再接 Python 的 `/api/audio`**：先只返回 `{"transcript": "..."}`，前端 `console.log` 出来，确认上传链路通。
3. **接 faster-whisper**：`pip install faster-whisper`，先用 `tiny` 模型验证流程，再换 `small`。
4. **接大模型**：把 `data.js` 的模拟 `CONTENT` 换成接口返回的 `card`。
5. **最后做流式**（可选）：等前面稳定了再考虑 WebSocket。

---

## 8. 必踩的坑（提前说）

| 坑 | 现象 | 解法 |
|---|---|---|
| `file://` 下没有麦克风 | `getUserMedia` 直接 reject / `navigator.mediaDevices` 为 undefined | 必须用 `http://localhost` 或 https。用 `python -m http.server` 或 `npm start` |
| Safari 不支持 webm | `MediaRecorder` 构造报错 | 先 `isTypeSupported` 探测，回退 `audio/mp4` |
| webm 分片不能单独解码 | 流式识别时后面的片段全是噪音 | 要么每段重新 start/stop，要么前端送 PCM |
| 忘记关麦 | 浏览器标签页一直显示录音图标 | `onstop` 里 `getTracks().forEach(t => t.stop())` |
| 上传大文件超时 | 30s 后 504 | 限制 25MB、加 `AbortSignal.timeout`、或分片 |
| 中文识别标点少 | 文本一长串没断句 | faster-whisper 加 `vad_filter=True`；或后处理用 LLM 加标点 |
| CORS | 前端 5500、后端 8000 时被拦 | FastAPI 加 `CORSMiddleware` |
| Python 环境冲突 | 装完 faster-whisper 后 torch 版本乱 | 用 venv；本项目不需要 torch，faster-whisper 自带 CTranslate2 |

---

## 9. 一句话选型

- **只想尽快看到"说话→出卡片"**：方案 D（浏览器 API）+ 现有模拟卡片，半小时。
- **想要可控、可离线、以后能换模型**：方案 A，浏览器采音 + Python FastAPI + faster-whisper，一到两天。
- **想做"边说边出字"的产品级体验**：方案 B，一周起，先把 A 跑稳再动。
- **完全不想碰网页**：方案 C，但那就不是这个项目了。
