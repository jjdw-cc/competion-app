/* ===== 滑块 → 文本实时改写 ===== */
const state = { depth: 1, fun: 1, len: 1 };

function paintSlider(input) {
  const key = input.dataset.key;
  const v = +input.value;
  const cap = key[0].toUpperCase() + key.slice(1);
  const fill = $('fill' + cap);
  if (fill) fill.style.width = v + '%';
  const band = toBand(v);
  $('lbl' + cap).textContent = LABELS[key][band];
  $('ticks' + cap).innerHTML = LABELS[key].map((l, i) => `<span class="${i === band ? 'on' : ''}">${l}</span>`).join('');
  return band;
}

document.querySelectorAll('.range').forEach(input => {
  paintSlider(input);
  input.addEventListener('input', () => {
    const band = paintSlider(input);
    const key = input.dataset.key;
    if (state[key] !== band) {
      state[key] = band;
      renderAll(true);
      toast(`已切换为「${LABELS[key][band]}」版本`);
    }
  });
});
renderAll(false);
