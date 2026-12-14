/* Help — 처음 쓰는 방법과 자주 묻는 질문을 먼저, 기능별 개발 현황은 아래 별도 영역에 */
import { icon } from '../icons.js';
import { badge } from '../ui.js';
import { FEATURES } from '../features.js';

const statusBadge = f => f.status === 'soon' ? badge('soon', '출시 예정') : badge(f.status);

export function render(el) {
  el.innerHTML = `
  <div class="view-head"><div><div class="eyebrow">Help</div><h1>이용 안내</h1><p>처음 쓰는 방법, 파일 형식과 기능 차이, 자주 묻는 질문을 확인하세요.</p></div></div>

  <section class="surface block">
    <div class="surface-head"><h2>처음 쓰는 방법</h2></div>
    <ol class="steps">
      <li><b>Studio</b>에서 MP3 · WAV · MIDI 파일을 끌어다 놓거나 <b>파일 선택</b>을 누르세요. 파일이 없으면 <b>예제 열기</b>로 체험할 수 있어요.</li>
      <li>재생 버튼이나 <kbd>Space</kbd>로 재생해요. 파형이나 피아노롤을 누르면 그 위치로 이동해요.</li>
      <li>파형 · 피아노롤을 <b>끌어서</b> 연습할 구간(A-B)을 고르고 <b>구간만 재생</b>, <b>반복</b>을 켜 보세요. 시간을 직접 입력할 수도 있어요.</li>
      <li><b>저장</b>을 누르면 이 기기에 보관돼요. 새로고침해도 이어서 작업할 수 있고, <b>Library</b>에서 다시 열 수 있어요.</li>
      <li><b>Analysis</b>에서 분석을 실행하고 내 연주 수준을 고르면 마디별 개인 난이도와 어려운 구간이 나와요.</li>
      <li><b>Arrange</b>에서 어려운 구간을 편곡하고, <b>AI Coach</b>에서 연습 계획을 받은 뒤, <b>Practice</b>에서 속도 · 메트로놈 · 반복으로 연습하고 녹음해 보세요.</li>
    </ol>
  </section>

  <div class="two-col block">
    <section class="surface">
      <div class="surface-head"><h2>자주 묻는 질문</h2></div>
      <div class="faq">
        <details><summary>지원하는 파일 형식은?</summary><p>MP3 · WAV · MIDI(.mid)를 100MB까지 열 수 있어요.</p></details>
        <details><summary>MIDI와 MP3 · WAV는 기능이 어떻게 다른가요?</summary><p>MIDI는 실제 음표로 난이도를 계산하고 편곡 파일을 만들 수 있어요. MP3 · WAV는 소리에서 BPM · 조성 · 코드를 추정하며, 편곡 파일은 만들지 않고 코드 간소화 제안만 해요. 속도 변경은 둘 다 되지만 MP3 · WAV는 약간 울릴 수 있어요.</p></details>
        <details><summary>AI Coach는 생성형 AI인가요?</summary><p>아니요. 분석 · 난이도 · 편곡 데이터와 내 프로필로 답하는 규칙 기반 코칭이에요. 외부 AI나 서버를 쓰지 않고, 지원하지 않는 질문은 지원하지 않는다고 알려 줘요.</p></details>
        <details><summary>녹음은 어디에 저장되고 어떻게 지우나요?</summary><p>마이크는 "녹음 시작"을 누를 때만 켜지고, 녹음 파일은 서버로 보내지 않고 이 브라우저에만 저장돼요. Practice의 녹음 목록에서 다운로드 · 삭제할 수 있고, 프로젝트를 삭제하면 함께 삭제돼요. 브라우저 데이터를 지우면 사라질 수 있어요.</p></details>
        <details><summary>요금제와 결제는요?</summary><p>이 서비스는 대학 창업과제용 프로토타입이에요. PRO 결제는 모의이고 실제 청구가 없으며 금융정보를 받지 않아요. 데모에서는 모든 핵심 기능을 그대로 써 볼 수 있어요.</p></details>
        <details><summary>올린 음원이 서버에 저장되나요?</summary><p>아니요. 파일은 브라우저 안에서만 처리되고 어디로도 전송되지 않아요. 저장 버튼을 누르면 이 기기의 브라우저 저장소에만 보관돼요.</p></details>
        <details><summary>다른 기기에서도 내 프로젝트를 볼 수 있나요?</summary><p>아직은 안 돼요. 저장한 프로젝트는 저장한 기기 · 브라우저에서만 열려요. 실제 계정 · 동기화는 출시 예정이에요.</p></details>
        <details><summary>파일이 열리지 않아요.</summary><p>MP3 · WAV · MIDI(.mid)만 열 수 있고 100MB까지예요. 확장자만 바꾼 파일, 손상된 파일, 아주 긴 음원(기기 메모리를 넘는 경우)은 열 수 없으며 이유를 화면에 알려 드려요.</p></details>
        <details><summary>MIDI 소리가 실제 피아노와 달라요.</summary><p>MIDI는 브라우저에서 만든 합성음으로 재생해요. 모든 악기를 같은 음색으로 들려주며 실제 녹음된 악기 소리가 아니에요.</p></details>
        <details><summary>아이폰에서 소리가 안 나요.</summary><p>무음 모드(벨소리 스위치)를 끄고 볼륨을 올려 주세요. 일부 iOS 버전은 무음 모드에서 웹 오디오 소리를 내지 않아요.</p></details>
        <details><summary>분석 결과는 얼마나 정확한가요?</summary><p>MIDI는 실제 음표로 계산한 값이라 정확하지만, MP3 · WAV는 소리에서 추정한 값이라 틀릴 수 있어요. 화면에 '추정값' 표시가 붙어요.</p></details>
                <details><summary>이전 홈페이지는 어디 있나요?</summary><p><a href="classic.html">이전 홈페이지</a>에서 그대로 볼 수 있어요.</p></details>
      </div>
    </section>
    <section class="surface">
      <div class="surface-head"><h2>키보드 단축키</h2></div>
      <dl class="kv keys">
        <dt><kbd>Space</kbd></dt><dd>재생 / 일시정지 (글자 입력 중에는 동작하지 않음)</dd>
        <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>파형 · 피아노롤에서 1초 이동 (Shift: 5초)</dd>
        <dt><kbd>+</kbd> <kbd>−</kbd></dt><dd>파형 · 피아노롤 확대 · 축소</dd>
        <dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>피아노롤 음높이 이동</dd>
        <dt>Ctrl + 휠</dt><dd>마우스 위치 기준 확대 · 축소</dd>
        <dt>Shift + 휠</dt><dd>좌우 이동</dd>
        <dt><kbd>Esc</kbd></dt><dd>대화상자 · 열린 메뉴 · 패널 닫기</dd>
      </dl>
    </section>
  </div>

  <section class="surface block">
    <div class="surface-head"><h2>기능별 이용 현황</h2><span class="grow"></span><span class="dim small">${FEATURES.filter(f => f.status !== 'soon').length} / ${FEATURES.length} 이용 가능</span></div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>기능</th><th>상태</th><th>비고</th></tr></thead>
      <tbody>${FEATURES.map(f => `<tr><td>${f.name}</td><td>${statusBadge(f)}</td><td class="dim">${f.note || ''}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="legend-badges help-legend">${badge('live')}<span class="dim small">실제로 작동</span>${badge('symbolic')}<span class="dim small">코드 이름 등 기호를 규칙으로 계산</span>${badge('estimate')}<span class="dim small">규칙 · 모델로 추정한 값</span>${badge('synth')}<span class="dim small">실제 악기가 아닌 합성음</span>${badge('soon')}<span class="dim small">개발 중 · 아직 사용할 수 없음</span></div>
  </section>
  <p class="note-line" style="margin-top:14px">${icon('info')}<span>실제 운영하는 고객센터 · 연락처 · 사업자 정보는 없어요. 이 사이트는 대학 디지털 창업실무 과제용 프로토타입이에요.</span></p>`;
}
