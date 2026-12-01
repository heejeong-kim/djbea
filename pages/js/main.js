// ===== 헤더: 스크롤 시 배경 전환 =====
const header = document.getElementById('header');
const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// (모바일 메뉴 제거 — 헤더에는 강의교안 바로가기 CTA만 노출)

// ===== 스크롤 등장 모션 =====
const io = new IntersectionObserver(entries => {
  entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
}, { threshold: 0, rootMargin: "0px 0px -8% 0px" }); // 긴 섹션(모바일 교안)도 일부만 보이면 등장
document.querySelectorAll('.reveal').forEach(el => io.observe(el));

// ===== 히어로 콘솔: 프롬프트 타이핑 + 단계 진행 애니메이션 =====
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const prompts = [
  "… [기준] 자료 10종을 입력 가능·가공 후 입력·승인 서비스에서만·입력 금지로 판단해. [조건] 기관 규정 확인이 필요하면 [확인 필요] …",
  "… [대조] 신청서·세금계산서·송금증빙·인증서를 접수번호별로 대조해. [출처] 값마다 파일명과 쪽을 적어 …",
  "… [통합] 2022~2026 실적 5개 파일을 표준 열로 합쳐. [검수] 원본 행 수 − 제외 행 = 통합 행 수 …",
  "… [작성] 결과보고서 양식 1~6 항목대로 초안을 써. [숫자] 집행표 오류 셀은 다시 계산한 값으로 …",
  "… [평가] 후보 사업의 수요·중복성·실행 가능성·성과지표를 표로 비교해. [조건] 최종 선정은 담당자 …"
];
const typed = document.getElementById('typed');
const steps = [...document.querySelectorAll('#flow .flow-step')];
const bar = document.getElementById('bar');
const pct = document.getElementById('pct');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function setStep(i) {
  steps.forEach((s, k) => {
    s.classList.toggle('is-active', k === i);
    s.classList.toggle('is-done', k < i);
    s.querySelector('.state').textContent = k < i ? '완료' : (k === i ? '처리 중' : '대기');
  });
  const p = Math.round((i / steps.length) * 100);
  bar.style.width = p + '%';
  pct.textContent = p + '%';
}

// 가장 긴 프롬프트가 들어갈 높이를 미리 확보 (타이핑 중 줄 수가 바뀌어 히어로 높이가 출렁이는 현상 방지)
const promptBox = typed ? typed.closest('.prompt') : null;
function reservePromptHeight() {
  if (!promptBox) return;
  const keep = typed.textContent;
  promptBox.style.minHeight = '';
  let max = 0;
  for (const p of prompts) { typed.textContent = p; max = Math.max(max, promptBox.offsetHeight); }
  typed.textContent = keep;
  promptBox.style.minHeight = max + 'px';
}
reservePromptHeight();
let prt; window.addEventListener('resize', () => { clearTimeout(prt); prt = setTimeout(reservePromptHeight, 150); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(reservePromptHeight); // 웹폰트 적용 후 다시 계산

async function run() {
  if (reduce) { // 모션 최소화 환경: 완료 상태로 고정
    typed.textContent = prompts[4];
    setStep(steps.length); return;
  }
  while (true) {
    for (let i = 0; i < prompts.length; i++) {
      setStep(i);
      typed.textContent = '';
      for (const ch of prompts[i]) { typed.textContent += ch; await sleep(30); }
      await sleep(1100);
    }
    setStep(steps.length);
    await sleep(2200);
  }
}
if (typed && steps.length) run();

// ===== 플로팅 TOP 버튼: 일정 높이 이상 스크롤 시 노출 =====
const toTop = document.getElementById('toTop');
const toggleTop = () => toTop.classList.toggle('is-show', window.scrollY > 480);
window.addEventListener('scroll', toggleTop, { passive: true });
toggleTop();
toTop.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
});

// (히어로 배경 모션은 js/hero-fx.js 에서 처리)

// ===== 2~4교시 교안 비밀번호 =====
// 정적 페이지의 표시만 제어합니다. 비공개 교안에는 서버 인증이 필요합니다.
const lessonPasswordDigest = 'e78ade4ce722f944316a251dbaa19c5f685801f6f047af0f22c171f7f2cb5c19';

const isLocalLessonPreview = location.protocol === 'file:' ||
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

// 1~4교시 모두 기본 닫힘 · 펼치면 비밀번호 입력

document.querySelectorAll('[data-lesson-password]').forEach(form => {
  const access = form.closest('.lesson-access');
  const result = access.closest('.acc-body').querySelector('.lesson-password-result');
  const showLesson = () => {
    access.hidden = true;
    result.hidden = false;
  };

  // 로컬에서 열어도 비밀번호를 거치도록 함 (예전의 로컬 자동 열림 제거)

  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const message = form.querySelector('[role="status"]');

  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    message.textContent = '';
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;

    try {
      const bytes = new TextEncoder().encode(input.value.trim());
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      if (hex !== lessonPasswordDigest) {
        input.setAttribute('aria-invalid', 'true');
        message.textContent = '비밀번호가 일치하지 않아요. 다시 확인해 주세요.';
        input.focus();
        return;
      }

      form.reset();
      showLesson();
      result.focus();
    } catch {
      message.textContent = '비밀번호를 확인할 수 없어요. HTTPS 또는 로컬 웹서버에서 다시 열어 주세요.';
    } finally {
      button.disabled = false;
    }
  });
});
