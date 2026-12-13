/* Home — 브랜드 소개와 서비스 이용을 연결하는 첫 화면 */
import { icon } from '../icons.js';
import { flowBar } from '../ui/flow.js';
import { openExample } from '../data/project.js';
import { bus } from '../store.js';

const SERVICES = [
  { icon: 'analysis', en: 'Music Analysis', ko: '음악 분석', desc: '곡의 빠르기 · 조성 · 코드 · 구조와 구간별 연주 난이도를 보여 줘요.', now: '지금 가능: 코드 이름을 입력한 코드 진행 분석', live: true, to: 'analysis' },
  { icon: 'arrange', en: 'Smart Arrange', ko: '맞춤형 편곡', desc: '원곡 멜로디는 지키고, 막히는 구간만 내 실력에 맞게 쉽게 바꿔요.', now: '준비 중 · Studio에서 고른 구간을 그대로 이어받아요', to: 'arrange' },
  { icon: 'coach', en: 'AI Music Coach', ko: 'AI 연주 코칭', desc: '"더 부드럽게" 같은 표현을 강약 · 터치 · 페달 · 프레이징으로 풀어 줘요.', now: '준비 중 · 요청 입력 화면만 미리 볼 수 있어요', to: 'coach' },
  { icon: 'practice', en: 'Practice Mode', ko: '연습 모드', desc: '어려운 구간을 반복하고 속도를 낮춰 익힌 뒤 내 연주를 비교해요.', now: '지금 가능: Studio에서 A-B 구간 반복 재생', live: true, to: 'practice' }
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
        <button class="btn btn-secondary btn-lg" type="button" data-try>${icon('music')}예제로 체험하기</button>
      </div>
      <p class="hero-status">${icon('info')}<span>음악 파일 불러오기 · 실제 파형과 피아노롤 · 구간 반복 재생 · 이 기기에 저장은 지금 쓸 수 있어요. 음원 분석 · 편곡 · AI 코칭은 준비 중이에요.</span></p>
    </div>
    <figure class="hero-film">
      <video src="MeloMR_showreel.mp4" poster="MeloMR_poster.jpg" controls playsinline preload="none" aria-label="MeloMR 브랜드 필름 (15초)"></video>
      <figcaption><span>Brand film · 15초</span><span class="dim">재생하면 약 20MB를 내려받아요</span></figcaption>
    </figure>
  </section>

  <section class="home-block">
    <div class="section-title">작업 흐름<small>하나의 프로젝트로 다섯 단계를 이어 가요</small></div>
    ${flowBar('')}
  </section>

  <section class="home-block">
    <div class="section-title">지금 바로 쓸 수 있는 기능</div>
    <div class="quick">
      <a class="quick-item" href="#/studio">
        <span class="quick-ico">${icon('wave')}</span>
        <span class="quick-text"><b>음악 불러오기 · 재생</b><small>MP3 · WAV 실제 파형, MIDI 피아노롤</small></span>
      </a>
      <a class="quick-item" href="#/studio">
        <span class="quick-ico">${icon('repeat')}</span>
        <span class="quick-text"><b>A-B 구간 반복</b><small>끌어서 구간을 고르고 반복해서 들어요</small></span>
      </a>
      <a class="quick-item" href="#/analysis">
        <span class="quick-ico">${icon('analysis')}</span>
        <span class="quick-text"><b>코드 진행 분석</b><small>코드 이름으로 화성 기능 · 난이도 계산</small></span>
      </a>
      <a class="quick-item" href="#/challenge">
        <span class="quick-ico">${icon('challenge')}</span>
        <span class="quick-text"><b>CHORD CHALLENGE</b><small>30초 코드 구성음 게임</small></span>
      </a>
    </div>
  </section>

  <section class="home-block">
    <div class="section-title">MeloMR이 하는 일<small>음악을 대신 만들지 않고, 내가 연주할 음악을 이해하고 발전시키도록 도와요</small></div>
    <div class="services">
      ${SERVICES.map(s => `
      <a class="service" href="#/${s.to}">
        <span class="service-ico">${icon(s.icon)}</span>
        <span class="service-body">
          <b><span lang="en">${s.en}</span> <span class="service-ko">${s.ko}</span></b>
          <span class="service-desc">${s.desc}</span>
          <span class="service-now${s.live ? ' live' : ''}">${s.now}</span>
        </span>
      </a>`).join('')}
    </div>
  </section>`;
  el.querySelector('[data-try]').onclick = () => { location.hash = '#/studio'; openExample('audio'); };
  // 저장된 프로젝트가 복원되면 작업 흐름 표시만 갱신 (영상 재생은 끊지 않음)
  const refresh = () => { const f = el.querySelector('.flowbar'); if (f) f.outerHTML = flowBar(''); };
  const offs = ['session', 'selection', 'project'].map(e => bus.on(e, refresh));
  return () => offs.forEach(f => f());
}
