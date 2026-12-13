/* =========================================================
   Arrange — 맞춤형 편곡 작업 공간
   편곡 엔진은 STEP 05에서 연결합니다. 지금은 화면 구조만 있고 모든 조작은 비활성화되어 있습니다.
   ========================================================= */
import { icon } from '../icons.js';
import { esc, soon, empty } from '../ui.js';
import { session } from '../store.js';

export function render(el) {
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Arrange</div><h1>맞춤형 편곡</h1>
      <p>원곡의 멜로디와 구조는 지키면서, 선택한 구간만 내 실력과 원하는 표현에 맞게 바꿉니다.</p></div>
    <div class="actions">${soon(5)}</div>
  </div>
  <div class="locked-bar" role="note">${icon('lock')}<span>편곡 엔진은 아직 연결되지 않았어요. 아래 조작은 STEP 05에서 활성화됩니다.</span></div>

  <section class="surface block">
    <div class="surface-head">
      <div class="seg" role="tablist" aria-label="버전">
        <button type="button" role="tab" aria-selected="true" disabled>원곡</button>
        <button type="button" role="tab" aria-selected="false" disabled>편곡</button>
        <button type="button" role="tab" aria-selected="false" disabled>비교</button>
      </div>
      <span class="grow"></span>
      <span class="dim small">${session.project ? esc(session.project.name) : '원곡 없음'}</span>
    </div>
    <div class="surface-body">
      <div class="range-pick">
        <span class="label">편곡할 구간</span>
        <div class="range-pick-track" aria-disabled="true"><span>구간을 선택하려면 음원 파형이 필요합니다 (STEP 02 · 05)</span></div>
        <div class="row"><button class="btn btn-ghost btn-sm" type="button" disabled>전체 곡</button><button class="btn btn-ghost btn-sm" type="button" disabled>선택 구간만</button></div>
      </div>
      <div class="compare">
        <div class="compare-lane"><div class="compare-head"><b>원곡</b><span class="dim small">Original</span></div>
          ${empty({ ico: 'music', title: '원곡 데이터 없음', text: session.project ? '파일은 열려 있지만 음표 데이터는 STEP 02 · 03 이후에 생깁니다.' : '<a href="#/studio">Studio</a>에서 음원이나 MIDI를 먼저 열어 주세요.', compact: true })}</div>
        <div class="compare-lane"><div class="compare-head"><b>편곡</b><span class="dim small">Arrangement</span></div>
          ${empty({ ico: 'arrange', title: '편곡 결과 없음', text: '편곡 엔진이 연결되면 원곡과 나란히 비교할 수 있어요.', compact: true })}</div>
      </div>
    </div>
  </section>

  <section class="surface block">
    <div class="surface-head"><h2>편곡 원칙</h2></div>
    <div class="surface-body principles">
      <div><b>멜로디 보존</b><p>원곡의 주요 멜로디 음은 그대로 두고, 반주와 화음의 밀도부터 조절합니다.</p></div>
      <div><b>부분 편곡</b><p>곡 전체가 아니라 막히는 구간만 골라 바꿀 수 있게 합니다.</p></div>
      <div><b>근거 표시</b><p>무엇을 왜 바꿨는지 마디별로 설명하고, 원곡과 바로 비교해 들을 수 있게 합니다.</p></div>
    </div>
  </section>`;
}

/* 오른쪽 패널: 편곡 설정 (모두 비활성화) */
export function panel(el) {
  el.innerHTML = `
  <section class="psec">
    <h3>난이도<span class="grow"></span>${soon(5)}</h3>
    <div class="seg full" role="group" aria-label="편곡 난이도">
      <button type="button" aria-pressed="false" disabled>초급</button>
      <button type="button" aria-pressed="true" disabled>중급</button>
      <button type="button" aria-pressed="false" disabled>고급</button>
    </div>
  </section>
  <section class="psec stack">
    <h3>구성</h3>
    <label class="switch disabled"><input type="checkbox" checked disabled><span class="track"></span>멜로디 유지</label>
    <label class="switch disabled"><input type="checkbox" disabled><span class="track"></span>화음 단순화</label>
    <div class="field"><label for="arLh">왼손 반주</label>
      <select class="select" id="arLh" disabled><option>원곡 유지</option><option>근음만</option><option>근음 + 5도</option><option>단순 분산화음</option></select></div>
    <div class="field"><label for="arDen">음표 밀도</label>
      <input class="range" id="arDen" type="range" min="0" max="100" value="50" disabled>
      <span class="hint">적게 ↔ 원곡 그대로</span></div>
  </section>
  <section class="psec stack">
    <h3>표현</h3>
    <div class="field"><label for="arTempo">템포</label>
      <input class="range" id="arTempo" type="range" min="50" max="120" value="100" disabled><span class="hint">원곡 대비 50~120%</span></div>
    <div class="field"><label for="arDyn">강약</label>
      <select class="select" id="arDyn" disabled><option>원곡 유지</option><option>더 부드럽게</option><option>대비를 크게</option></select></div>
  </section>
  <section class="psec">
    <button class="btn btn-primary" type="button" disabled style="width:100%">${icon('arrange')}편곡 만들기</button>
    <p class="dim small" style="margin-top:8px">편곡 엔진 연결 후 사용할 수 있어요.</p>
  </section>`;
}
