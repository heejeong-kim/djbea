/* =========================================================
   pager.js - 목록 페이징(1페이지 30개) 공용
   · Pager.slice(list, page) → 해당 페이지 항목
   · Pager.nav(total, page, key) → 페이지 버튼 HTML(data-pg="key|n")
   ========================================================= */
const Pager = (() => {
  const SIZE = 30;
  const pages = (total) => Math.max(1, Math.ceil(total / SIZE));
  const clamp = (page, total) => Math.min(Math.max(1, page || 1), pages(total));
  const slice = (list, page) => { const p = clamp(page, list.length); return list.slice((p - 1) * SIZE, p * SIZE); };
  const offset = (page, total) => (clamp(page, total) - 1) * SIZE;
  function nav(total, page, key) {
    const n = pages(total), p = clamp(page, total);
    if (total <= SIZE) return `<div class="pg-wrap"><span class="pg-info">전체 ${total}건</span></div>`;
    const btn = (v, label, dis, on) => `<button type="button" class="pg-btn ${on ? "is-on" : ""}" data-pg="${key}|${v}" ${dis ? "disabled" : ""}>${label}</button>`;
    const win = [...new Set([1, n, p - 2, p - 1, p, p + 1, p + 2])].filter(v => v >= 1 && v <= n).sort((a, b) => a - b);
    let html = "", prev = 0;
    for (const v of win) { if (v - prev > 1) html += `<span class="pg-gap">…</span>`; html += btn(v, v, false, v === p); prev = v; }
    const from = (p - 1) * SIZE + 1, to = Math.min(p * SIZE, total);
    return `<div class="pg-wrap"><span class="pg-info">${from}–${to} / 전체 ${total}건</span>
      <div class="pg">${btn(p - 1, "‹ 이전", p === 1)}${html}${btn(p + 1, "다음 ›", p === n)}</div></div>`;
  }
  return { SIZE, slice, nav, offset, clamp };
})();
