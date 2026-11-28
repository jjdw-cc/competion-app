/* ===== 录音：波形 + 计时（克制无扩散动画） =====
 *
 * ⚠️ 这里是【演示逻辑】，并没有真正采集音频：
 *    - 没有 getUserMedia，也没有 MediaRecorder；
 *    - 波形是每 120ms 随机生成的高度；
 *    - 「说完了」之后由 parser.js 用 sleep 假装在识别。
 *
 * 真正录音要加在 startListening() / stopListening() 里：
 *    getUserMedia → MediaRecorder → onstop 拿 Blob → POST /api/audio。
 * 逐行写法见 docs/03-recording-and-python.md 第 4 节。
 */
const BAR_COUNT = 28;
for (let i = 0; i < BAR_COUNT; i++) $('wave').appendChild(document.createElement('i'));
const bars = [...$('wave').children];

let timers = {};

function startListening() {
  screen.classList.add('listening');
  $('micBtn').setAttribute('aria-pressed', 'true');
  $('micBtn').setAttribute('aria-label', '停止录音');
  const start = Date.now();
  timers.wave = setInterval(() => {
    bars.forEach((b, i) => {
      const center = 1 - Math.abs(i - BAR_COUNT / 2) / (BAR_COUNT / 2);
      b.style.height = (6 + Math.random() * 26 * (0.35 + center)) + 'px';
    });
  }, 120);
  timers.clock = setInterval(() => {
    const s = Math.floor((Date.now() - start) / 1000);
    $('timer').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }, 250);
}

function stopListening() {
  Object.values(timers).forEach(clearInterval);
  timers = {};
  screen.classList.remove('listening');
  $('micBtn').setAttribute('aria-pressed', 'false');
  $('micBtn').setAttribute('aria-label', '开始录音');
  bars.forEach(b => (b.style.height = '6px'));
  $('timer').textContent = '00:00';
}

$('micBtn').addEventListener('click', () => {
  if (screen.classList.contains('listening')) return finish();
  startListening();
});
$('doneBtn').addEventListener('click', () => finish());
