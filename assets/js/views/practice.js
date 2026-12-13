/* Practice — 연습 모드 (STEP 07 · 08에서 연결) */
import { icon } from '../icons.js';
import { soon, empty } from '../ui.js';

export function render(el) {
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Practice</div><h1>연습 모드</h1>
      <p>어려운 구간만 잘라 반복하고, 속도를 낮춰 익힌 뒤, 내 연주를 녹음해 개선점을 확인합니다.</p></div>
    <div class="actions">${soon(7)}</div>
  </div>
  <div class="locked-bar" role="note">${icon('lock')}<span>연습 기능은 음원 재생 엔진(STEP 02) 이후 STEP 07 · 08에서 순서대로 활성화됩니다.</span></div>

  <section class="surface block">
    <div class="surface-head"><h2>연습 구간</h2><span class="grow"></span>${soon(7)}</div>
    <div class="surface-body">
      <div class="ab-track" aria-disabled="true">
        <span class="ab-marker a">A</span><span class="ab-marker b">B</span>
        <span class="dim small">음원을 열면 파형 위에서 A · B 지점을 지정합니다</span>
      </div>
      <div class="practice-controls">
        <div class="pc"><span class="pc-label">${icon('repeat')}A-B 반복</span><label class="switch disabled"><input type="checkbox" disabled><span class="track"></span><span class="sr-only">A-B 반복</span></label>${soon(7)}</div>
        <div class="pc"><span class="pc-label">${icon('clock')}재생 속도</span><input class="range" type="range" min="50" max="120" value="100" disabled aria-label="재생 속도"><span class="num dim">100%</span>${soon(7)}</div>
        <div class="pc"><span class="pc-label">${icon('metronome')}메트로놈</span><label class="switch disabled"><input type="checkbox" disabled><span class="track"></span><span class="sr-only">메트로놈</span></label>${soon(7)}</div>
        <div class="pc"><span class="pc-label">${icon('layers')}원곡 · 편곡 비교</span><div class="seg"><button type="button" aria-pressed="true" disabled>원곡</button><button type="button" aria-pressed="false" disabled>편곡</button></div>${soon(7)}</div>
        <div class="pc"><span class="pc-label">${icon('mic')}연주 녹음</span><button class="btn btn-secondary btn-sm" type="button" disabled>${icon('mic')}녹음 시작</button>${soon(8)}</div>
      </div>
    </div>
  </section>

  <div class="two-col">
    <section class="surface"><div class="surface-head"><h2>연습 기록</h2></div>
      ${empty({ ico: 'clock', title: '연습 기록이 없어요', text: '연습한 구간 · 속도 · 시간이 이 기기에 자동으로 기록됩니다 (STEP 07).' })}</section>
    <section class="surface"><div class="surface-head"><h2>개선도 분석</h2></div>
      ${empty({ ico: 'analysis', title: '비교할 녹음이 없어요', text: '녹음한 연주의 음 정확도 · 박자 안정성 변화를 그래프로 보여 줍니다 (STEP 08).' })}</section>
  </div>`;
}
