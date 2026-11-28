/* ===== 通用工具 ===== */
const $ = id => document.getElementById(id);
const screen = $('screen');
const toBand = v => (v < 34 ? 0 : v < 67 ? 1 : 2);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 1800);
}
