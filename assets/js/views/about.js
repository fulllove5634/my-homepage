/* About — 브랜드 소개 · 개발 목적 · 차별화 방향 · 기존 작업물 */
import { icon } from '../icons.js';

export function render(el) {
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">About</div><h1>MeloMR 소개</h1>
      <p>음악의 기준은, 당신. — 음악에 나를 맞추는 것이 아니라, 나에게 음악을 맞추다.</p></div>
  </div>

  <section class="about-hero surface">
    <img src="MeloMR_poster.jpg" alt="MeloMR 브랜드 포스터" width="1920" height="1080" loading="lazy">
    <div class="about-copy">
      <div class="hero-kicker">Your Music. Your Expression.</div>
      <h2>음악을 대신 만들지 않고, 내가 연주할 음악을 이해하고 발전시키도록 돕습니다</h2>
      <p>MeloMR은 사용자가 원하는 음악이나 자신의 연주를 올리면 음악의 구조를 이해하도록 돕고, 개인의 연주 실력에 맞게 편곡하며, 음악적 표현과 연습 방법까지 안내하는 음악 코칭 플랫폼을 목표로 합니다.</p>
      <ul class="about-pillars"><li>${icon('analysis')}<span><b>음악 이해</b>구조 · 코드 · 난이도</span></li><li>${icon('arrange')}<span><b>개인 맞춤 편곡</b>원곡을 지키며 내 실력에 맞게</span></li><li>${icon('coach')}<span><b>연주 표현</b>강약 · 터치 · 페달 · 프레이징</span></li><li>${icon('practice')}<span><b>연습 지원</b>구간 반복 · 기록</span></li></ul>
    </div>
  </section>

  <section class="surface block"><div class="surface-head"><h2>누구를 위한 서비스인가요?</h2></div><div class="surface-body"><ul class="pr-recent"><li><b>취미 · 독학 연주자</b> — 어려운 구간을 찾고 내 수준에 맞게 연습하고 싶은 사람</li><li><b>음악 전공생 · 입시생</b> — 레슨 사이의 연습을 더 정확하게 하고 싶은 사람</li><li><b>음악학원 · 개인 강사 · 교육기관</b> — 학생별 맞춤 자료가 필요한 사람 (TEAM은 출시 예정)</li></ul>
    <p class="small muted">MeloMR은 대학 디지털 창업실무 과제로 만든 <b>프로토타입</b>이에요. 실제 회원 · 결제 서버는 없고, 운영 중인 회사 · 고객센터 · 사업자 정보도 없어요. 개인 데이터는 이 브라우저에만 저장돼요.</p></div></section>

  <div class="about-grid">
    <section class="surface">
      <div class="surface-head"><h2>개발 목적</h2></div>
      <div class="surface-body stack">
        <p>악보를 읽을 수 있어도 "왜 이 마디가 어렵고, 어떻게 연습해야 하는지"는 혼자 알기 어렵습니다. 전문 레슨은 비용 부담이 큽니다.</p>
        <p>MeloMR은 취미 연주자, 독학 연주자, 음악 전공생과 입시생이 레슨 사이의 시간을 더 정확하게 연습할 수 있도록 돕는 것을 목표로 합니다.</p>
      </div>
    </section>
    <section class="surface">
      <div class="surface-head"><h2>서비스 방향</h2><span class="grow"></span><span class="dim small">일반적인 경향 비교</span></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th></th><th>음악 생성 중심 서비스</th><th>MeloMR</th></tr></thead>
        <tbody>
          <tr><th scope="row">출발점</th><td>프롬프트로 새 곡 만들기</td><td>내가 연주할 곡 · 내 연주</td></tr>
          <tr><th scope="row">결과물</th><td>완성된 음원</td><td>분석 · 맞춤 편곡 · 연습 계획</td></tr>
          <tr><th scope="row">사용자 역할</th><td>듣는 사람</td><td>연주하는 사람</td></tr>
          <tr><th scope="row">핵심 가치</th><td>빠른 창작</td><td>이해 · 표현 · 실력 향상</td></tr>
        </tbody>
      </table></div>
      <p class="dim small about-disclaimer">서비스 유형별 일반적인 방향을 비교한 것이며, 특정 서비스의 기능 유무를 조사 · 검증한 결과가 아니에요.</p>
    </section>
  </div>

  <section class="surface block">
    <div class="surface-head">${icon('film')}<h2>브랜드 필름</h2><span class="grow"></span><span class="dim small">15초 · 1920×1080 · 모션그래픽</span></div>
    <div class="surface-body"><video class="about-video" src="MeloMR_promo_15s.mp4" poster="MeloMR_promo_poster.jpg" controls playsinline preload="none" aria-label="MeloMR 홍보 영상 (15초 모션그래픽)"></video></div>
  </section>

  <section class="surface block">
    <div class="surface-head">${icon('folder')}<h2>이전 작업물</h2><span class="grow"></span><span class="dim small">주소 유지</span></div>
    <ul class="archive">
      <li><a href="classic.html"><b>MeloMR 1.0 홈페이지</b><span>코드 진행 데모 · 요금제 데모 · 한국어 / English / 中文</span>${icon('arrowRight')}</a></li>
      <li><a href="chord-challenge/"><b>CHORD CHALLENGE</b><span>30초 코드 구성음 게임</span>${icon('arrowRight')}</a></li>
      <li><a href="tour.html"><b>THE GANGNEUNG EDIT.</b><span>강릉 관광 큐레이션 사이트 (수업 과제)</span>${icon('arrowRight')}</a></li>
      <li><a href="promo.html"><b>THE GANGNEUNG EDIT. 15초 필름</b><span>관광 홍보 영상 (수업 과제)</span>${icon('arrowRight')}</a></li>
    </ul>
  </section>`;
}
