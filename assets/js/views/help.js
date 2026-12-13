/* Help — 이용 안내 · 기능 현황 · 단축키 · 자주 묻는 질문 */
import { icon } from '../icons.js';
import { badge, soon } from '../ui.js';
import { FEATURES } from '../features.js';

const statusBadge = f => f.status === 'soon' ? soon(f.step) : badge(f.status);

export function render(el) {
  el.innerHTML = `
  <div class="view-head"><div><div class="eyebrow">Help</div><h1>이용 안내</h1><p>MeloMR 2.0은 단계별로 개발 중입니다. 지금 쓸 수 있는 기능과 준비 중인 기능을 확인하세요.</p></div></div>

  <section class="surface block">
    <div class="surface-head"><h2>시작하기</h2></div>
    <ol class="steps">
      <li><b>Analysis</b>에서 예시 진행을 고르거나 코드를 직접 입력하고 <b>분석하기</b>를 누르세요.</li>
      <li>마디를 누르면 오른쪽 패널에서 화성 기능 · 난이도 이유 · 대리 코드 후보를 볼 수 있어요.</li>
      <li><b>미리듣기</b>를 누르면 하단 플레이어에서 재생 · 일시정지 · 위치 이동 · 반복을 할 수 있어요.</li>
      <li><b>Studio</b>에서 MP3 · WAV · MIDI 파일을 열어 둘 수 있어요. 재생과 분석은 다음 단계에서 연결됩니다.</li>
    </ol>
  </section>

  <section class="surface block">
    <div class="surface-head"><h2>기능별 현재 상태</h2><span class="grow"></span><span class="dim small">${FEATURES.filter(f => f.status !== 'soon').length} / ${FEATURES.length} 이용 가능</span></div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>기능</th><th>상태</th><th>비고</th></tr></thead>
      <tbody>${FEATURES.map(f => `<tr><td>${f.name}</td><td>${statusBadge(f)}</td><td class="dim">${f.note || ''}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="legend-badges help-legend">${badge('live')}<span class="dim small">실제로 작동</span>${badge('symbolic')}<span class="dim small">코드 이름 등 기호를 규칙으로 계산</span>${badge('estimate')}<span class="dim small">규칙 · 모델로 추정한 값</span>${badge('synth')}<span class="dim small">실제 악기가 아닌 합성음</span></div>
  </section>

  <div class="two-col">
    <section class="surface">
      <div class="surface-head"><h2>키보드 단축키</h2></div>
      <dl class="kv keys">
        <dt><kbd>Space</kbd></dt><dd>재생 / 일시정지 (재생할 음원이 있을 때)</dd>
        <dt><kbd>Tab</kbd></dt><dd>다음 버튼 · 메뉴로 이동</dd>
        <dt><kbd>Esc</kbd></dt><dd>열린 메뉴 · 패널 닫기 (모바일 · 태블릿)</dd>
      </dl>
    </section>
    <section class="surface">
      <div class="surface-head"><h2>자주 묻는 질문</h2></div>
      <div class="faq">
        <details><summary>올린 음원이 서버에 저장되나요?</summary><p>아니요. 지금은 모든 처리가 브라우저 안에서만 이루어지고, 파일은 어디로도 전송되지 않습니다.</p></details>
        <details><summary>분석 결과는 얼마나 정확한가요?</summary><p>코드 진행 분석은 입력한 코드 이름을 음악 이론 규칙으로 계산합니다. 음원 분석이 연결되면 정확도 측정 결과를 함께 공개할 예정입니다.</p></details>
        <details><summary>결제는 어떻게 하나요?</summary><p>아직 결제 기능이 없으며 요금을 받지 않습니다. 이용권은 정식 출시 때 안내합니다.</p></details>
        <details><summary>이전 홈페이지는 어디 있나요?</summary><p><a href="classic.html">이전 홈페이지</a>에서 그대로 볼 수 있어요.</p></details>
      </div>
    </section>
  </div>
  <p class="note-line" style="margin-top:14px">${icon('info')}<span>정식 고객센터는 출시 전에 마련할 예정입니다. 현재 표시된 연락처는 없습니다.</span></p>`;
}
