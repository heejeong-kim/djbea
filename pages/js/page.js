// =========================================================
// 교시별 페이지 공통 스크립트 — 스크롤 등장 모션, TOP 버튼
// (index의 main.js에는 히어로 애니메이션이 있어 교시 페이지에서는 이 파일을 씀)
// =========================================================
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 스크롤 등장 모션
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }), { threshold: 0, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
  // 플로팅 TOP 버튼
  const toTop = document.getElementById('toTop');
  if (toTop) {
    const toggle = () => toTop.classList.toggle('is-show', window.scrollY > 480);
    window.addEventListener('scroll', toggle, { passive: true }); toggle();
    toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }));
  }
})();

// ===== 교시 스티키 바: 상단에 붙으면 그림자·교시 제목 표시 =====
(() => {
  const bar = document.querySelector('.pg-sticky');
  if (!bar) return;
  const sentinel = document.createElement('div');
  sentinel.setAttribute('aria-hidden', 'true');
  bar.before(sentinel);
  new IntersectionObserver(([e]) => bar.classList.toggle('is-stuck', !e.isIntersecting),
    { rootMargin: '-69px 0px 0px 0px', threshold: 0 }).observe(sentinel);
})();
