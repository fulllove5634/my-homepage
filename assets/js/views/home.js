/* Home — 브랜드 소개와 서비스 이용을 연결하는 첫 화면 */
import { icon } from '../icons.js';
import { badge, soon } from '../ui.js';

const SERVICES = [
  { icon: 'analysis', en: 'Music Analysis', ko: '음악의 구조와 연주 난이도를 이해합니다.', now: '코드 진행 분석은 지금 이용 가능 (코드 이름 입력 기반)', step: 3, live: true, to: 'analysis' },
  { icon: 'arrange', en: 'Smart Arrange', ko: '원곡의 매력을 유지하며 나의 실력에 맞게 편곡합니다.', now: '원곡 멜로디를 지키는 부분 편곡 엔진', step: 5, to: 'arrange' },
  { icon: 'coach', en: 'AI Music Coach', ko: '추상적인 음악적 표현을 구체적인 연주 방법으로 연결합니다.', now: '강약 · 터치 · 페달 · 프레이징 가이드', step: 6, to: 'coach' },
  { icon: 'practice', en: 'Practice Mode', ko: '어려운 구간을 집중적으로 연습하고 연주를 개선합니다.', now: '구간 반복 · 속도 조절 · 녹음 피드백', step: 7, to: 'practice' }
];
const FLOW = [
  { en: 'Upload', ko: '음원 · MIDI 열기', step: 2 },
  { en: 'Analyze', ko: '구조 · 코드 · 난이도', step: 3 },
  { en: 'Customize', ko: '실력 맞춤 편곡', step: 5 },
  { en: 'Practice', ko: '구간 반복 · 코칭', step: 7 },
  { en: 'Improve', ko: '녹음 · 피드백', step: 8 }
];

export function render(el) {
  el.innerHTML = `
  <section class="hero">
    <div class="hero-copy">
      <div class="hero-kicker">AI Music Analysis &amp; Coaching Studio</div>
      <h1 class="hero-title" lang="en">Your Music.<br><span>Your Expression.</span></h1>
      <p class="hero-lead">음악을 이해하고, 나에게 맞게 편곡하고, 나만의 표현으로 연주하세요.</p>
      <p class="hero-sub">음악에 나를 맞추는 것이 아니라, 나에게 음악을 맞추다.</p>
      <div class="hero-ctas">
        <a class="btn btn-primary btn-lg" href="#/studio">${icon('upload')}음악 분석 시작하기</a>
        <a class="btn btn-secondary btn-lg" href="#/about">MeloMR 둘러보기</a>
      </div>
      <p class="hero-status">${icon('info')}<span>MeloMR 2.0은 개발 중입니다. 지금은 코드 진행 분석과 합성음 미리듣기를 이용할 수 있고, 음원 분석은 순서대로 열립니다.</span></p>
    </div>
    <figure class="hero-film">
      <video src="MeloMR_showreel.mp4" poster="MeloMR_poster.jpg" controls playsinline preload="none" aria-label="MeloMR 브랜드 필름 (15초)"></video>
      <figcaption><span>Brand film · 15초</span><span class="dim">재생하면 약 20MB를 내려받아요</span></figcaption>
    </figure>
  </section>

  <section class="home-block">
    <div class="section-title">지금 바로 쓸 수 있는 기능<span class="grow"></span></div>
    <div class="quick">
      <a class="quick-item" href="#/analysis">
        <span class="quick-ico">${icon('analysis')}</span>
        <span class="quick-text"><b>코드 진행 분석</b><small>코드를 입력하면 화성 기능 · 조성 · 마디별 난이도를 보여 줍니다</small></span>
        ${badge('symbolic')}
      </a>
      <a class="quick-item" href="#/analysis">
        <span class="quick-ico">${icon('music')}</span>
        <span class="quick-text"><b>코드 진행 미리듣기</b><small>하단 플레이어로 재생 · 반복 · 위치 이동</small></span>
        ${badge('synth')}
      </a>
      <a class="quick-item" href="#/challenge">
        <span class="quick-ico">${icon('challenge')}</span>
        <span class="quick-text"><b>CHORD CHALLENGE</b><small>30초 동안 코드 구성음을 찾는 게임</small></span>
        ${badge('live')}
      </a>
    </div>
  </section>

  <section class="home-block">
    <div class="section-title">MeloMR이 하는 일<small>음악을 대신 만들지 않고, 내 음악을 이해하고 연주하도록 돕습니다</small></div>
    <div class="services">
      ${SERVICES.map((s, i) => `
      <a class="service" href="#/${s.to}">
        <span class="service-no num">0${i + 1}</span>
        <span class="service-ico">${icon(s.icon)}</span>
        <span class="service-body">
          <b lang="en">${s.en}</b>
          <span class="service-ko">${s.ko}</span>
          <span class="service-now">${s.now}</span>
        </span>
        <span class="service-badge">${s.live ? badge('symbolic', '일부 이용 가능') : soon(s.step)}</span>
      </a>`).join('')}
    </div>
  </section>

  <section class="home-block">
    <div class="section-title">이용 과정</div>
    <ol class="flow">
      ${FLOW.map((f, i) => `
      <li class="flow-step">
        <span class="flow-idx num">${i + 1}</span>
        <b lang="en">${f.en}</b>
        <span>${f.ko}</span>
        ${soon(f.step)}
      </li>`).join('')}
    </ol>
    <p class="note-line" style="margin-top:12px">${icon('info')}<span>각 단계는 표시된 개발 단계(STEP)에서 실제 기능으로 연결됩니다. 연결 전에는 버튼이 비활성화되어 있고, 임의의 분석 결과를 보여 주지 않습니다.</span></p>
  </section>`;
}
