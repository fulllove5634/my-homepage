/* =========================================================
   AI Coach — 음악적 표현 요청을 구체적인 연주 방법으로 연결
   AI 모델은 STEP 06에서 서버를 통해 연결합니다. 지금은 입력 화면과 결과 구조만 있으며
   가짜 AI 답변을 만들지 않습니다.
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, soon, empty } from '../ui.js';
import { session } from '../store.js';
import { sharedSelection } from '../ui/flow.js';
import { fmtPrecise, badge } from '../ui.js';

const EXAMPLES = [
  '포르테를 더욱 강렬하게 표현하고 싶어요.',
  '빗물에 젖어드는 듯한 감성으로 연주하고 싶어요.',
  '왼손 반주보다 오른손 멜로디를 강조하고 싶어요.',
  '클라이맥스를 더욱 극적으로 표현하고 싶어요.',
  '이 구간을 부드럽고 서정적으로 연주하고 싶어요.'
];
const GUIDE = [
  ['target', '음악적 표현 의도', '요청을 어떤 음악적 목표로 해석했는지'],
  ['gauge', '강약 조절', '셈여림의 크기와 변화 위치'],
  ['hand', '터치 · 아티큘레이션', '건반을 누르는 깊이, 레가토 · 스타카토'],
  ['layers', '프레이징', '숨 쉬는 지점과 음악 문장의 방향'],
  ['clock', '템포 · 루바토', '빠르기를 늘이고 당기는 위치'],
  ['metronome', '페달 사용', '댐퍼 페달을 밟고 떼는 타이밍'],
  ['keys', '왼손 · 오른손 균형', '멜로디와 반주의 음량 비율'],
  ['analysis', '구간별 개선점', '마디 단위로 바꿀 부분'],
  ['music', '모범 연주 예시', '설명을 반영한 비교 재생'],
  ['practice', '추천 연습 방법', '느린 템포 · 분리 연습 순서']
];
let draft = '';

export function render(el) {
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">AI Coach</div><h1>AI 연주 코칭</h1>
      <p>원하는 느낌을 말로 적으면, 선택한 구간에 맞춰 강약 · 터치 · 페달 · 프레이징으로 풀어 드립니다. 하나의 정답 대신 여러 해석을 함께 제안합니다.</p></div>
    <div class="actions">${soon(6)}</div>
  </div>
  ${sharedSelection('코칭 받을 구간')}

  <div class="coach-grid">
    <section class="surface coach-ask">
      <div class="surface-head"><span class="step-tag">1</span><h2>내 요청</h2><span class="grow"></span><span class="dim small">사용자 입력</span></div>
      <div class="surface-body stack">
        <div class="ctx-row">
          <div class="ctx"><span>음원</span><b>${session.project ? esc(session.project.name) : '선택 안 됨'}</b></div>
          <div class="ctx"><span>구간</span><b class="num">${session.project && session.project.selection ? `${fmtPrecise(session.project.selection.a)}–${fmtPrecise(session.project.selection.b)}` : '곡 전체'}</b></div>
          <div class="ctx"><span>악기</span><b>피아노</b></div>
        </div>
        <div class="field">
          <label for="coachInput">어떻게 연주하고 싶나요?</label>
          <textarea class="textarea" id="coachInput" rows="4" maxlength="500" placeholder="예) 이 구간을 부드럽고 서정적으로 연주하고 싶어요.">${esc(draft)}</textarea>
          <span class="hint"><span data-count>${draft.length}</span>/500</span>
        </div>
        <div class="examples" aria-label="입력 예시">
          ${EXAMPLES.map(x => `<button class="ex-chip" type="button" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}
        </div>
        <div class="row">
          <button class="btn btn-primary" type="button" disabled>${icon('send')}코칭 받기</button>
          <span class="dim small">AI 코칭은 준비 중이에요. 입력한 내용은 어디에도 전송되지 않아요.</span>
        </div>
      </div>
    </section>

    <section class="surface coach-out">
      <div class="surface-head"><span class="step-tag out">2</span><h2>코칭 결과</h2><span class="grow"></span><span class="chip" data-tone="idle">아직 결과 없음</span>${badge('soon')}</div>
      <p class="coach-out-note">AI 코칭이 연결되면 아래 항목별로 결과가 채워져요. 지금은 결과를 임의로 만들지 않아요.</p>
      <ol class="guide">
        ${GUIDE.map(([ic, t, d]) => `<li><span class="guide-ico">${icon(ic)}</span><span class="guide-text"><b>${t}</b><small>${d}</small></span><span class="guide-val dim">—</span></li>`).join('')}
      </ol>
    </section>
  </div>`;

  const ta = $('#coachInput', el), cnt = $('[data-count]', el);
  ta.addEventListener('input', () => { draft = ta.value; cnt.textContent = ta.value.length; });
  $$('[data-ex]', el).forEach(b => b.onclick = () => { ta.value = b.dataset.ex; draft = ta.value; cnt.textContent = ta.value.length; ta.focus(); });
}

export function panel(el) {
  el.innerHTML = `
  <section class="psec">
    <h3>코칭 엔진</h3>
    <dl class="kv">
      <dt>상태</dt><dd>준비 중 · 연결 안 됨</dd>
      <dt>처리 방식</dt><dd>서버 경유 (키는 공개 코드에 넣지 않음)</dd>
    </dl>
  </section>
  <section class="psec">
    <h3>여러 가지 해석</h3>
    ${empty({ ico: 'coach', title: '아직 해석이 없어요', text: '요청 하나에 서로 다른 연주 해석 2~3가지를 나란히 보여 주고, 각각을 구간에 연결합니다.', compact: true })}
  </section>
  <section class="psec">
    <h3>요청 기록</h3>
    ${empty({ ico: 'clock', title: '기록 없음', text: '코칭 요청과 결과는 기능이 준비되면 프로젝트에 함께 저장돼요.', compact: true })}
  </section>`;
}
