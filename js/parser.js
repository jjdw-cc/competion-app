/* ===== 解析等待（以后在这里接入真实的语音识别 / AI 接口） ===== */
async function finish() {
  stopListening();
  const steps = ['正在识别语音…', '提取核心概念…', '检索相关资料…', '生成知识卡片…'];
  $('overlay').classList.add('show');
  for (let i = 0; i < steps.length; i++) {
    $('parseStep').textContent = steps[i];
    $('parseBar').style.width = ((i + 1) / steps.length * 100) + '%';
    await sleep(550);
  }
  await sleep(200);
  $('overlay').classList.remove('show');
  showCard();
}
