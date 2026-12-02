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

// ===== 우측 플로팅 독: 목차 · 교시 이동 · TOP =====
(() => {
  const toTop = document.getElementById('toTop');
  const pills = document.querySelector('.pgh-pills');
  if (!toTop || !pills) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dock = document.createElement('div');
  dock.className = 'fdock';
  const icon = {
    toc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none"/></svg>',
    per: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg>'
  };
  // 목차 패널: PART별 목차 + 교시 전체 정리
  const tocPanel = document.createElement('div');
  tocPanel.className = 'fdock-panel'; tocPanel.id = 'fdockToc'; tocPanel.hidden = true;
  let tocHtml = '<strong class="fdock-h">목차</strong>';
  document.querySelectorAll('details.acc-item[id^="lesson-"]').forEach(acc => {
    const no = acc.querySelector('.acc-no')?.textContent.trim() || '';
    const ti = acc.querySelector('.acc-head b')?.textContent.trim() || '';
    tocHtml += `<a class="fdock-part" href="#${acc.id}"><span>${no}</span>${ti}</a>`;
    const list = acc.querySelector('.toc-list');
    if (list) {
      const c = list.cloneNode(true);
      c.querySelectorAll('.req-dot').forEach(b => b.remove());
      c.removeAttribute('id'); c.className = 'fdock-list';
      tocHtml += c.outerHTML;
    }
  });
  // PART 밖 독립 섹션(예: 환경 세팅하기)
  document.querySelectorAll('section.block[data-dock="setup"]').forEach(sec => {
    const h = sec.querySelector('h2 .hl')?.textContent.trim() || '환경 세팅';
    tocHtml += `<a class="fdock-part fdock-setup" href="#${sec.id}"><span>준비</span>${h}</a>`;
    const subs = [...sec.querySelectorAll(':scope > .sub[id]')].map(sub => {
      const h3 = sub.querySelector('h3'); const sm = sub.querySelector('summary');
      let t = '';
      if (h3) { const no = h3.querySelector('i')?.textContent.trim() || ''; t = (no ? no + ' ' : '') + [...h3.childNodes].filter(n => n.nodeName !== 'I').map(n => n.textContent).join('').trim(); }
      else if (sm) { const tag = sm.querySelector('.ref-tag')?.textContent.trim(); t = (tag ? '[' + tag + '] ' : '') + [...sm.childNodes].filter(n => !(n.classList && n.classList.contains('ref-tag'))).map(n => n.textContent).join('').trim(); }
      return `<li><a href="#${sub.id}">${t}</a></li>`;
    }).join('');
    if (subs) tocHtml += `<ol class="fdock-list"><li><ol class="toc-sub">${subs}</ol></li></ol>`;
  });
  const wrap = document.querySelector('[id$="-wrap"].block');
  if (wrap) tocHtml += `<a class="fdock-part fdock-wrap" href="#${wrap.id}">${wrap.querySelector('h2')?.textContent.trim() || '정리'}</a>`;
  tocPanel.innerHTML = tocHtml;
  // 교시 이동 패널
  const perPanel = document.createElement('div');
  perPanel.className = 'fdock-panel fdock-per'; perPanel.id = 'fdockPer'; perPanel.hidden = true;
  let perHtml = '<strong class="fdock-h">Part 이동</strong>';
  pills.querySelectorAll('a').forEach(a => {
    const cur = a.classList.contains('is-current');
    const label = a.childNodes[0].textContent.trim();
    perHtml += `<a href="${a.getAttribute('href')}"${cur ? ' class="is-current" aria-current="page"' : ''}>${label}${cur ? '<em>보는 중</em>' : ''}</a>`;
  });
  perHtml += '<a class="fdock-home" href="../index.html#lesson-docs">강의교안 목록</a>';
  perPanel.innerHTML = perHtml;
  const mk = (cls, label, ic, panel) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'fdock-btn ' + cls;
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', panel.id);
    b.innerHTML = ic;
    b.setAttribute('aria-label', label); b.title = label;
    return b;
  };
  const bToc = mk('fdock-toc', '목차', icon.toc, tocPanel);
  const bPer = mk('fdock-per-btn', 'Part 이동', icon.per, perPanel);
  dock.append(tocPanel, perPanel, bToc, bPer, toTop);
  document.body.appendChild(dock);
  const pairs = [[bToc, tocPanel], [bPer, perPanel]];
  const closeAll = except => pairs.forEach(([b, p]) => { if (p !== except) { p.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
  pairs.forEach(([b, p]) => b.addEventListener('click', e => {
    e.stopPropagation(); const open = p.hidden; closeAll(p);
    p.hidden = !open; b.setAttribute('aria-expanded', String(open));
  }));
  dock.addEventListener('click', e => { if (e.target.closest('.fdock-panel a')) closeAll(); });
  document.addEventListener('click', e => { if (!dock.contains(e.target)) closeAll(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
  // 접힌 [참고] 토글로 이동할 때 펼치기
  tocPanel.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const t = document.querySelector(a.getAttribute('href'));
    const d = t && t.querySelector(':scope > details'); if (d) d.open = true;
  });
})();
