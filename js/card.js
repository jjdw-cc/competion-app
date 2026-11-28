/* ===== 卡片：入场 + 逐字打印 + 内容渲染 ===== */
function showCard() {
  const d = new Date();
  $('cardTime').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  screen.classList.add('has-card');
  $('resetBtn').classList.add('show');
  // 重新触发轻柔淡入
  const card = $('card'); card.style.animation = 'none'; card.offsetHeight; card.style.animation = '';
  renderAll(false);
  typewriter($('transcript'), TRANSCRIPT);
}

function typewriter(el, text) {
  el.textContent = '';
  let i = 0;
  clearInterval(typewriter._t);
  typewriter._t = setInterval(() => {
    el.textContent += text[i++];
    if (i >= text.length) clearInterval(typewriter._t);
  }, 35);
}

// 只有内容变化的块才做淡出淡入
function setSlot(el, html, wrapEl) {
  const show = html != null;
  if (show && el.innerHTML === html && !el.hidden) return;
  if (!show) {
    el.hidden = true;
    el.innerHTML = '';
    if (wrapEl) wrapEl.hidden = true;
    return;
  }
  el.hidden = false;
  if (wrapEl) wrapEl.hidden = false;
  el.classList.add('fade');
  el.innerHTML = html;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('fade')));
}

// 高度平滑过渡
function withHeight(mutate, animate) {
  const box = $('cardBody');
  if (!animate) { mutate(); box.style.height = 'auto'; return; }
  const from = box.offsetHeight;
  box.style.height = from + 'px';
  mutate();
  const to = $('bodyInner').offsetHeight;
  requestAnimationFrame(() => (box.style.height = to + 'px'));
  box.addEventListener('transitionend', function h() { box.style.height = 'auto'; box.removeEventListener('transitionend', h); });
}

// 根据滑块状态（state，定义在 controls.js）渲染卡片
function renderAll(animate) {
  const { depth, fun, len } = state;
  withHeight(() => {
    setSlot($('slotDef'), CONTENT.defs[depth]);
    setSlot($('slotAnalogy'), CONTENT.analogies[fun], $('wrapAnalogy'));
    setSlot($('slotFormula'), depth === 2 ? CONTENT.formula : null, $('wrapFormula'));
    const n = [2, 3, 4][len];
    setSlot(
      $('slotPoints'),
      CONTENT.points.slice(0, n).map(p =>
        `<li><span class="drag-handle" aria-hidden="true">⋮⋮</span><span class="pt-bullet"></span><span class="pt-text">${p}</span></li>`
      ).join('')
    );
    setSlot($('slotNote'), len === 2 ? CONTENT.note : null, $('wrapNote'));
  }, animate);
  $('chipDepth').textContent = '深度：' + LABELS.depth[depth];
  $('chipFun').textContent = '趣味：' + LABELS.fun[fun];
  $('chipLen').textContent = '篇幅：' + LABELS.len[len];
}

// 「再录一条」：收起卡片并重置滑块
$('resetBtn').addEventListener('click', () => {
  screen.classList.remove('has-card');
  $('resetBtn').classList.remove('show');
  document.querySelectorAll('.range').forEach(input => {
    input.value = 50;
    state[input.dataset.key] = paintSlider(input);
  });
});
