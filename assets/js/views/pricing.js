/* Pricing — 이용권 구성안. 결제 기능은 없으며 결제가 가능한 것처럼 보이지 않게 합니다. */
import { icon } from '../icons.js';
import { soon } from '../ui.js';

const PLANS = [
  { id: 'free', name: 'Free', ko: '무료', price: '0원', note: '계속 무료', who: '처음 써 보는 연주자', points: ['음악 불러오기 · 파형 · 피아노롤', 'A-B 구간 반복 · 이 기기에 저장', '코드 진행 분석', '음원 분석 월 3곡 (예정)'] },
  { id: 'pro', name: 'Pro', ko: '개인 연주자', price: '월 9,900원', note: '예정 가격 · 출시 때 바뀔 수 있어요', main: true, who: '꾸준히 연습하는 개인', points: ['Free의 모든 기능', '음원 분석 무제한 (예정)', '맞춤형 부분 편곡 · 다운로드 (예정)', 'AI 연주 코칭 월 100회 (예정)'] },
  { id: 'team', name: 'Team', ko: '레슨 · 학원', price: '가격 미정', note: '출시 전 안내', who: '선생님과 학생', points: ['Pro의 모든 기능', '학생 관리 · 과제 공유 (예정)', '좌석별 AI 코칭 (예정)'] }
];
const ROWS = [
  ['코드 진행 분석 · 미리듣기', ['✓', '✓', '✓']],
  ['음원 · MIDI 열기, 파형 · 피아노롤, 구간 반복', ['✓', '✓', '✓']],
  ['이 기기에 프로젝트 저장', ['✓', '✓', '✓']],
  ['음원 분석 (BPM · 조성 · 코드)', ['월 3곡', '무제한', '무제한']],
  ['구간별 난이도', ['기본', '상세', '상세']],
  ['맞춤형 부분 편곡', ['—', '✓', '✓']],
  ['AI 연주 코칭', ['월 5회', '월 100회', '좌석별']],
  ['연주 녹음 피드백', ['—', '✓', '✓']],
  ['편곡 결과 다운로드 (MIDI · MusicXML)', ['—', '✓', '✓']],
  ['학생 관리 · 과제 공유', ['—', '—', '✓']]
];
const mark = v => v === '✓' ? `<span class="yes">${icon('check')}<span class="sr-only">포함</span></span>` : v === '—' ? '<span class="dim">—</span>' : v;

export function render(el) {
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Pricing</div><h1>이용권 안내</h1>
      <p>정식 출시 때 제공할 이용권 구성안이에요. '예정' 표시 기능은 아직 개발 중이며, 기능 범위와 가격은 바뀔 수 있어요.</p></div>
    <div class="actions">${soon(9)}</div>
  </div>
  <div class="locked-bar warn" role="note">${icon('alert')}<span><b>현재 결제 기능이 없습니다.</b> 어떤 요금도 청구되지 않으며, 계좌 이체나 구매 코드도 받지 않습니다.</span></div>

  <div class="plan-cards">
    ${PLANS.map(p => `<section class="plan-card${p.main ? ' main' : ''}">
      <div class="pc-top"><b lang="en">${p.name}</b><span>${p.ko}</span></div>
      <strong class="num">${p.price}</strong>
      <small class="pc-note">${p.note}</small>
      <p class="pc-who">${p.who}</p>
      <ul>${p.points.map(x => `<li>${icon('check')}<span>${x}</span></li>`).join('')}</ul>
      <button class="btn ${p.main ? 'btn-primary' : 'btn-secondary'}" type="button" disabled>${p.id === 'free' ? '지금 무료로 이용 중' : '결제 기능 준비 중'}</button>
    </section>`).join('')}
  </div>
  <h2 class="section-title" style="margin-top:28px">기능 비교</h2>
  <section class="surface">
    <div class="table-wrap">
      <table class="table plans">
        <thead>
          <tr><th scope="col"><span class="sr-only">기능</span></th>
            ${PLANS.map(p => `<th scope="col" class="${p.main ? 'main' : ''}"><div class="plan-h"><b lang="en">${p.name}</b><span>${p.ko}</span><strong class="num">${p.price}</strong><small>${p.note}</small></div></th>`).join('')}</tr>
        </thead>
        <tbody>
          ${ROWS.map(([label, vals]) => `<tr><th scope="row">${label}</th>${vals.map((v, i) => `<td class="${PLANS[i].main ? 'main' : ''}">${mark(v)}</td>`).join('')}</tr>`).join('')}
          <tr class="cta-row"><th scope="row"></th>${PLANS.map(p => `<td class="${p.main ? 'main' : ''}"><button class="btn ${p.main ? 'btn-primary' : 'btn-secondary'} btn-sm" type="button" disabled>${p.id === 'free' ? '출시 후 이용' : '결제 준비 중'}</button></td>`).join('')}</tr>
        </tbody>
      </table>
    </div>
  </section>
  <p class="note-line" style="margin-top:14px">${icon('info')}<span>실제 결제는 사업자 등록과 결제 대행사 심사를 마친 뒤 연결할 예정이에요. 이용 한도는 브라우저가 아닌 서버에서 확인하도록 설계해요.</span></p>`;
}
