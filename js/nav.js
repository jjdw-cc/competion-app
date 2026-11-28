/* ===== 左侧导航 / 手机端抽屉 ===== */
const app = $('app');
const mobileQuery = matchMedia('(max-width: 860px)');
const openNav  = () => app.classList.add('nav-open');
const closeNav = () => app.classList.remove('nav-open');

$('menuBtn').addEventListener('click', openNav);
$('closeBtn').addEventListener('click', closeNav);
$('backdrop').addEventListener('click', closeNav);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeNav(); });
mobileQuery.addEventListener('change', closeNav);

function goPage(btn) {
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b === btn));
  $('pageTitle').textContent = btn.dataset.title;
  if (btn.dataset.page === 'record') {
    screen.classList.remove('show-placeholder');
    if (btn.dataset.openCard && !screen.classList.contains('has-card')) showCard();
  } else {
    stopListening();
    screen.classList.add('show-placeholder');
    $('phIcon').textContent = btn.dataset.icon || '📄';
    $('phTitle').textContent = btn.dataset.title;
    $('phDesc').textContent = btn.dataset.desc || '功能开发中…';
  }
  if (mobileQuery.matches) closeNav();
}

document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => goPage(btn)));

$('newBtn').addEventListener('click', () => {
  goPage(document.querySelector('.nav-item[data-page="record"]'));
  $('resetBtn').click();
});
