/* ===== 录音按钮：果冻按压 + 轻触音（Sound Lab「pebble」质感） =====
 *
 * 这个文件只管"按钮手感"，不碰录音状态机（那是 recorder.js 的事）。三块职责：
 *   ① 按压形变：pointerdown 加 .is-pressing，松手移除 → CSS 负责压扁与弹性回弹
 *   ② 按下的涟漪：在点击坐标插一个模糊圆点，动画结束即删
 *   ③ 轻触音：用 Web Audio 现场合成一记 ~170ms 的软"嗒"，不依赖任何音频文件
 *
 * 为什么用 IIFE：不往 window 上挂变量，避免和别的脚本抢名字。
 */
(function () {
  const btn = $('micBtn');
  if (!btn) return; // 页面里没有这个按钮就直接退出，不抛错

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- ① 按压 / 松开 ----------
   * 只切类名，具体形变交给 CSS：按下 110ms 压扁，松手 340ms 弹性回弹。 */
  const press = () => btn.classList.add('is-pressing');
  const release = () => btn.classList.remove('is-pressing');

  btn.addEventListener('pointerdown', e => {
    // 鼠标只认左键；触摸/触控笔的 button 恒为 0，不受影响
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    press();
  });

  // 三种"结束"都要复位：
  //   pointerup     正常松手
  //   pointercancel 被系统手势/来电打断
  //   pointerleave  按下后拖出按钮（此时不会再触发 click，不复位会永远卡在压扁态）
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => {
    btn.addEventListener(type, release);
  });

  // 键盘操作也要有同样的反馈，否则 Tab + 空格的用户会觉得按钮"没反应"
  btn.addEventListener('keydown', e => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (e.repeat) return; // 长按不连发
    press();
    tap();
  });
  btn.addEventListener('keyup', release);
  btn.addEventListener('blur', release); // 焦点被 Tab 走时复位

  /* ---------- ② 按下的涟漪 ----------
   * 以点击点为圆心插一个 span，CSS 让它放大 + 淡出，animationend 时删掉节点。
   * z-index 是 1（在图标 z-index 2 之下），所以只会"润湿"表面，不会糊住麦克风。 */
  btn.addEventListener('pointerdown', e => {
    if (reduced.matches) return; // 用户勾了"减少动态效果"就不放涟漪
    const rect = btn.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'pebble-ripple';
    ripple.style.left = (e.clientX - rect.left) + 'px'; // 视口坐标 → 按钮内坐标
    ripple.style.top = (e.clientY - rect.top) + 'px';
    ripple.addEventListener('animationend', () => ripple.remove()); // 用完即删，不留垃圾节点
    btn.appendChild(ripple);
  });

  /* ---------- ③ 轻触音 ----------
   * 信号链（两条并行，一起构成"软 + 脆"的质感）：
   *
   *   正弦 300→120Hz ──▶ 音量包络 0.12 ──▶ 低通 820Hz ──▶ 扬声器   （软低频"咚"）
   *   白噪声 80ms    ──▶ 带通 1900Hz ──▶ 音量包络 0.05 ──▶ 扬声器   （指尖的"擦"）
   *
   * 音频上下文是懒创建的：浏览器规定音频必须由用户手势启动，放在 pointerdown 里最稳。 */

  let ctx = null;   // AudioContext，全局只建一个
  let noise = null; // 白噪声 buffer，只生成一次，反复复用

  // 生成一段 80ms 的白噪声，带平方淡出（避免结尾"啪"的爆音）
  function noiseBuffer() {
    if (noise) return noise;
    const len = Math.floor(ctx.sampleRate * 0.08);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const fade = Math.pow(1 - i / len, 2);
      data[i] = (Math.random() * 2 - 1) * fade;
    }
    return noise;
  }

  function tap() {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume(); // 被自动播放策略挂起时补一次
      const t = ctx.currentTime;

      // —— 主体：一声快速下滑的软低频 ——
      const body = ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(300, t);                        // 起点：略高的"嗒"
      body.frequency.exponentialRampToValueAtTime(120, t + 0.085);  // 85ms 内滑到 120Hz → 下坠感 = "软"

      const bodyGain = ctx.createGain();
      // 注意：exponentialRamp 不接受 0，必须从一个极小值起步
      bodyGain.gain.setValueAtTime(0.0001, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.12, t + 0.006);  // 6ms 起音，够快才像"碰"
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17); // 170ms 衰减完

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 820; // 砍掉高频毛刺，只留圆润的部分
      lowpass.Q.value = 0.7;

      body.connect(bodyGain).connect(lowpass).connect(ctx.destination);
      body.start(t);
      body.stop(t + 0.2);

      // —— 指尖：50ms 的带通噪声，给"软"加一点点"脆" ——
      const click = ctx.createBufferSource();
      click.buffer = noiseBuffer();

      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1900;
      band.Q.value = 1.1;

      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.0001, t);
      clickGain.gain.exponentialRampToValueAtTime(0.05, t + 0.004);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

      click.connect(band).connect(clickGain).connect(ctx.destination);
      click.start(t);
      click.stop(t + 0.09);
    } catch (err) {
      /* 不支持 AudioContext 或被策略拦截时静默降级：
         按钮的按压、涟漪、录音流程都不受影响，只是没声音 */
    }
  }

  // 鼠标/触摸按下才发声；键盘在 keydown 里单独调用 tap()
  btn.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    tap();
  });
})();
