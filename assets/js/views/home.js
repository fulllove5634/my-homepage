/* Home — 브랜드 소개와 서비스 이용을 연결하는 첫 화면 */
import { icon } from '../icons.js';
import { flowBar } from '../ui/flow.js';
import { openExample } from '../data/project.js';
import { bus } from '../store.js';

const SERVICES = [
  { icon: 'analysis', en: 'Music Analysis', ko: '음악 분석 · 개인별 난이도', desc: 'BPM · 조성 · 코드와 마디별 난이도를 계산하고, 음악 자체의 난이도와 내가 느끼는 난이도를 나눠 보여 줘요.', now: '이용 가능 · MIDI는 음표 기반, MP3 · WAV는 추정', live: true, to: 'analysis' },
  { icon: 'arrange', en: 'Smart Arrange', ko: '맞춤형 부분 편곡', desc: '주요 멜로디와 나머지 구간은 그대로 두고, 어려운 구간만 내 수준에 맞게 쉽게 바꿔요. 편곡 전후 난이도도 다시 계산해요.', now: '이용 가능 · MIDI만 실제 편곡 / MP3 · WAV는 편곡 제안', live: true, to: 'arrange' },
  { icon: 'coach', en: 'AI Music Coach', ko: '개인 맞춤형 코칭', desc: '내 분석 결과로 어디를 어떻게 연습할지 알려 줘요. 생성형 AI가 아니라 분석 데이터로 답하는 규칙 기반 코칭이에요.', now: '이용 가능 · 규칙 기반 코칭', live: true, to: 'coach' },
  { icon: 'practice', en: 'Practice & Record', ko: '연습 · 녹음', desc: '재생 속도 50~120% · 메트로놈 · 구간 반복으로 연습하고, 내 연주를 녹음해 원곡과 번갈아 들어요.', now: '이용 가능 · 녹음은 이 기기에만 저장', live: true, to: 'practice' }
];
const FLOW7 = [['upload', '음악 업로드', 'studio'], ['analysis', '음악 분석', 'analysis'], ['target', '개인별 난이도 진단', 'analysis'], ['arrange', '맞춤형 부분 편곡', 'arrange'], ['coach', 'AI Coach', 'coach'], ['practice', '개인 맞춤형 연습', 'practice'], ['mic', '연주 녹음 · 기록', 'practice']];
const DIFFS = [['음악 난이도 ≠ 내 난이도', '곡 자체의 난이도와, 내 수준에서 느끼는 난이도를 따로 계산해요.'], ['내 수준에 맞는 분석', '연주 수준 · 경험 · 어려운 요소를 입력하면 같은 곡도 사람마다 다르게 진단해요.'], ['어려운 곳만 편곡', '막히는 구간만 골라 쉽게 바꾸고, 멜로디와 나머지 구간은 그대로 둬요.'], ['실제 데이터로 비교', '편곡 전후를 같은 분석 엔진으로 다시 계산해 난이도 변화를 보여 줘요.'], ['분석에서 연습까지 하나로', '분석 · 편곡 · 코칭 · 연습 · 녹음이 같은 프로젝트로 이어져요.'], ['솔직한 AI Coach', '규칙 기반 코칭임을 밝히고, 측정하지 않은 값은 만들어 내지 않아요.']];

export function render(el) {
  el.innerHTML = `
  <section class="hero">
    <div class="hero-copy">
      <div class="hero-kicker">MeloMR · AI 기반 개인 맞춤형 음악 분석 · 편곡 · 연습 플랫폼</div>
      <h1 class="hero-title">음악의 기준은,<br><span>당신.</span></h1>
      <p class="hero-lead">음악을 이해하고, 나에게 맞게 편곡하고, 내 수준에 맞게 연습하세요.</p>
      <p class="hero-sub">음악에 나를 맞추는 것이 아니라, 나에게 음악을 맞추다.</p>
      <div class="hero-ctas">
        <a class="btn btn-primary btn-lg" href="#/studio">${icon('upload')}음악 분석 시작하기</a>
        <button class="btn btn-secondary btn-lg" type="button" data-try>${icon('music')}예제로 체험하기</button>
      </div>
      <p class="hero-status">${icon('info')}<span>대학 디지털 창업실무 과제용 프로토타입이에요. 예제 MIDI로 분석 → 편곡 → 코칭 → 연습 → 녹음까지 회원가입 · 결제 없이 체험할 수 있어요. PRO 결제는 모의(데모)이며 실제 청구가 없어요.</span></p>
    </div>
    <figure class="hero-film">
      <video src="MeloMR_showreel.mp4" poster="MeloMR_poster.jpg" controls playsinline preload="none" aria-label="MeloMR 브랜드 필름 (15초)"></video>
      <figcaption><span>Brand film · 15초</span><span class="dim">재생하면 약 20MB를 내려받아요</span></figcaption>
    </figure>
  </section>

  <section class="home-block">
    <div class="section-title">서비스 흐름<small>하나의 프로젝트로 분석부터 연습 · 녹음까지 이어 가요</small></div>
    <ol class="flow7">${FLOW7.map(([ic, k, to]) => `<li><a href="#/${to}" style="display:flex;gap:6px;align-items:center;color:inherit">${icon(ic)}<span>${k}</span></a></li>`).join('')}</ol>
    <div style="margin-top:12px">${flowBar('')}</div>
  </section>

  <section class="home-block">
    <div class="section-title">MeloMR의 차별점</div>
    <div class="diff-grid">${DIFFS.map(([t, d]) => `<div><h3>${t}</h3><p class="small muted">${d}</p></div>`).join('')}</div>
  </section>

  <section class="home-block">
    <div class="section-title">MIDI와 MP3 · WAV, 무엇이 다를까요?<small>실제로 구현된 범위를 정확히 안내해요</small></div>
    <section class="surface"><div class="table-wrap"><table class="table">
      <thead><tr><th></th><th>MIDI</th><th>MP3 · WAV</th></tr></thead>
      <tbody>
        <tr><th scope="row">분석</th><td>실제 음표로 계산 (코드 · 리듬 · 음역 · 동시 음 · 양손)</td><td>소리에서 BPM · 조성 · 코드를 추정 (정확한 음표는 알 수 없음)</td></tr>
        <tr><th scope="row">맞춤형 편곡</th><td><b>실제 MIDI 음표를 바꿔 편곡</b> · 편곡본 재생 · .mid 다운로드</td><td>편곡 파일은 만들지 않고 <b>코드 간소화 제안</b>만 제공</td></tr>
        <tr><th scope="row">연습 속도</th><td>음높이 유지, 합성음으로 재생</td><td>음정 유지 시간 늘이기 (약한 울림 가능)</td></tr>
      </tbody>
    </table></div></section>
    <p class="note-line" style="margin-top:12px">${icon('info')}<span>AI Coach는 생성형 AI가 연결되어 있지 않은 <b>규칙 기반 개인 맞춤형 코칭</b>이에요. 녹음한 연주의 음정 · 리듬을 분석하지는 않고, 내가 직접 입력한 자기평가를 반영해요.</span></p>
  </section>

  <section class="home-block">
    <div class="section-title">바로 쓸 수 있는 기능</div>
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
        <span class="quick-text"><b>음악 분석 · 난이도 진단</b><small>BPM · 조성 · 코드와 마디별 난이도</small></span>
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
