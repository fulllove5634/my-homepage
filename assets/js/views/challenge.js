/* Challenge — 기존 CHORD CHALLENGE 게임 안내 (게임은 chord-challenge/ 주소 그대로 유지) */
import { icon } from '../icons.js';
import { badge } from '../ui.js';

function bestScore() {
  try { const v = JSON.parse(localStorage.getItem('melomr.best')); return Number.isFinite(v) ? v : null; } catch { return null; }
}

export function render(el) {
  const best = bestScore();
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Challenge</div><h1>CHORD CHALLENGE</h1>
      <p>30초, 화음을 완성하라. 숨어 있는 음을 찾아 코드를 완성하는 리듬 두더지 게임입니다.</p></div>
    <div class="actions">${badge('live')}</div>
  </div>

  <section class="surface challenge">
    <div class="challenge-main">
      <div class="challenge-chord" aria-hidden="true">
        <span class="cc-label">CURRENT CHORD</span>
        <b>C Major</b>
        <div class="cc-slots"><span>C</span><span>E</span><span>G</span></div>
      </div>
      <div class="challenge-copy">
        <h2>제시된 코드의 구성음을 찾아 누르세요</h2>
        <ul class="rules">
          <li><b class="num">30초</b><span>3, 2, 1 카운트다운 후 시작</span></li>
          <li><b class="num">7개</b><span>C · Dm · Em · F · G · Am · Bdim 코드가 무작위로 나와요</span></li>
          <li><b class="num">+2점</b><span>3연속 정답부터 2점씩 · 함정 NOISE · BROKEN · GLITCH는 −3점</span></li>
        </ul>
        <div class="reward">
          <span class="reward-ico">${icon('sparkle')}</span>
          <div><b>20점부터 등급별 보상 쿠폰</b><small>수업용 가상 쿠폰이에요. 실제 할인이나 결제에는 쓸 수 없어요.</small></div>
        </div>
        <div class="row cc-start">
          <a class="btn btn-primary btn-lg" href="chord-challenge/">${icon('play')}게임 시작하기</a>
          <span class="dim small">게임 화면으로 이동해요 · 소리가 나요</span>
        </div>
      </div>
    </div>
    <dl class="challenge-stats">
      <div><dt>이 기기 최고 기록</dt><dd class="num">${best === null ? '—' : best + '점'}</dd></div>
      <div><dt>게임 주소</dt><dd><a href="chord-challenge/">/my-homepage/chord-challenge/</a></dd></div>
      <div><dt>공동 순위표</dt><dd>연결 안 됨 <span class="dim small">(Supabase 설정 필요)</span></dd></div>
    </dl>
  </section>
  <p class="note-line" style="margin-top:14px">${icon('info')}<span>게임의 피아노 소리는 Web Audio로 만든 합성음입니다. 쿠폰은 수업용 가상 쿠폰이며 실제로 사용할 수 없습니다.</span></p>`;
}
