/* Pricing — 이용권 구성안. 결제 기능은 없으며 결제가 가능한 것처럼 보이지 않게 합니다. */
import { icon } from '../icons.js';
import { soon } from '../ui.js';

const PLANS = [
  { id: 'free', name: 'Free', ko: '무료', price: '0원', note: '계속 무료' },
  { id: 'pro', name: 'Pro', ko: '개인 연주자', price: '월 9,900원', note: '예정 가격 · 변동 가능', main: true },
  { id: 'team', name: 'Team', ko: '레슨 · 학원', price: '미정', note: '출시 전 안내' }
];
const ROWS = [
  ['코드 진행 분석 · 미리듣기', ['✓', '✓', '✓']],
  ['음원 · MIDI 열기와 재생', ['✓', '✓', '✓']],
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
      <p>MeloMR 정식 출시 때 제공할 이용권 구성안입니다. 기능 범위와 가격은 개발 과정에서 바뀔 수 있습니다.</p></div>
    <div class="actions">${soon(9)}</div>
  </div>
  <div class="locked-bar warn" role="note">${icon('alert')}<span><b>현재 결제 기능이 없습니다.</b> 어떤 요금도 청구되지 않으며, 계좌 이체나 구매 코드도 받지 않습니다.</span></div>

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
  <p class="note-line" style="margin-top:14px">${icon('info')}<span>실제 결제는 사업자 등록과 결제 대행사 심사를 마친 뒤 STEP 09에서 연결합니다. 이용 한도는 브라우저가 아닌 서버에서 확인하도록 설계합니다.</span></p>`;
}
