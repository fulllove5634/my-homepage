/* Pricing — 요금제 · 수익 구조 · 모의 결제 · 데모 이용권 등록
   대학 디지털 창업실무 과제용 프로토타입: 실제 결제 · 금전 청구 · 금융정보 수집이 없어요. */
import { icon } from '../icons.js';
import { $, $$, esc, toast, badge } from '../ui.js';
import { bus } from '../store.js';
import { getAccount, mockPay, redeem, daysLeft, fmtDay, DEMO_VOUCHERS, PRO_PRICE } from '../data/account.js';

const PLANS = [
  { id: 'free', name: 'FREE', ko: '무료', price: '월 0원', note: '계속 무료', who: '처음 써 보는 연주자', points: ['기본 음악 파일 업로드 (MP3 · WAV · MIDI)', '기본 음악 분석 · BPM · KEY · CHORD 확인', '기본 난이도 분석', '기본 음악 재생', '코드 챌린지 게임', '일부 맞춤형 기능 체험'] },
  { id: 'pro', name: 'PRO', ko: '개인 맞춤형 음악 서비스', price: '월 9,900원', note: '개인 사용자에게 가장 추천', main: true, who: '꾸준히 연습하는 개인 연주자', points: ['상세 음악 분석', '개인별 · 마디별 난이도 진단', '맞춤형 부분 편곡 · 편곡 전후 비교', '편곡본 MIDI 다운로드', '개인 맞춤형 AI Coach (규칙 기반)', '맞춤형 연습 계획', '연주 녹음 및 연습 기록 관리', '개인 음악 라이브러리'] },
  { id: 'team', name: 'TEAM', ko: '교육기관 · 음악 강사용', price: '가격 문의', note: '출시 예정 · 가격 미확정', who: '음악학원 · 개인 강사 · 교육기관 · 동아리와 팀', points: ['학생별 맞춤형 난이도 분석 (출시 예정)', '개인별 연습 자료 · 편곡본 제작 (출시 예정)', '교육용 음악 라이브러리 (출시 예정)', '학생별 연습 관리 (출시 예정)', '교육기관용 서비스 (출시 예정)'] }
];
/* 값: ✓ 이용 가능 / 체험 / 예정 / — */
const ROWS = [
  ['음악 업로드 · 재생 · 구간 반복', ['✓', '✓', '✓']],
  ['BPM · KEY · CHORD 분석', ['기본', '상세', '상세']],
  ['난이도 분석', ['기본', '개인별 · 마디별', '개인별 · 마디별']],
  ['맞춤형 부분 편곡 · 편곡 전후 비교', ['체험', '✓', '✓']],
  ['편곡본 MIDI 다운로드', ['체험', '✓', '✓']],
  ['AI Coach (규칙 기반) · 연습 계획', ['체험', '✓', '✓']],
  ['연습 모드 (속도 · 메트로놈 · 반복)', ['✓', '✓', '✓']],
  ['연주 녹음 · 연습 기록 관리', ['체험', '✓', '✓']],
  ['코드 챌린지 게임', ['✓', '✓', '✓']],
  ['학생별 관리 · 교육용 라이브러리', ['—', '—', '출시 예정']]
];
const mark = v => v === '✓' ? `<span class="yes">${icon('check')}<span class="sr-only">포함</span></span>` : v === '—' ? '<span class="dim">—</span>' : v === '출시 예정' ? '<span class="chip" data-tone="idle">출시 예정</span>' : `<span class="small">${v}</span>`;
const STEPS = ['요금제 선택', '상품 · 가격 확인', '구독 조건', '모의 결제 안내', '모의 결제', '완료', '이용권 · 상태'];

export function render(el) {
  let step = 0, agree1 = false, agree2 = false;
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Pricing</div><h1>요금제</h1>
      <p>FREE로 시작하고, 꾸준히 연습한다면 PRO로 이어가요. 교육기관용 TEAM은 출시 예정이에요.</p></div>
    <div class="actions">${badge('estimate', '데모 · 모의 결제')}</div>
  </div>
  <div class="locked-bar warn" role="note">${icon('alert')}<span><b>대학 디지털 창업실무 과제용 프로토타입이에요.</b> 실제 결제와 금전 청구는 발생하지 않고, 카드번호 · 계좌번호 · 비밀번호 등 금융정보를 받지 않아요. 구독 상태는 이 브라우저에만 저장되는 데모예요.</span></div>
  <div data-status></div>

  <div class="plan-cards">
    ${PLANS.map(p => `<section class="plan-card${p.main ? ' main' : ''}">
      ${p.main ? '<span class="plan-flag">가장 추천</span>' : ''}
      <div class="pc-top"><b lang="en">${p.name}</b><span>${p.ko}</span></div>
      <strong class="num">${p.price}</strong><small class="pc-note">${p.note}</small>
      <p class="pc-who">${p.who}</p>
      <ul>${p.points.map(x => `<li>${icon('check')}<span>${x}</span></li>`).join('')}</ul>
      ${p.id === 'free' ? `<a class="btn btn-secondary" href="#/studio">${icon('upload')}무료로 시작하기</a>` : p.id === 'pro' ? `<button class="btn btn-primary" type="button" data-start-pro>${icon('pricing')}PRO 시작하기 (모의 결제)</button>` : `<button class="btn btn-secondary" type="button" disabled>가격 문의 · 출시 예정</button>`}
    </section>`).join('')}
  </div>
  <p class="note-line" style="margin-top:12px">${icon('info')}<span>발표 · 체험용 데모에서는 FREE · PRO 구분과 관계없이 모든 핵심 기능을 그대로 써 볼 수 있어요. TEAM의 다중 사용자 관리 기능은 아직 구현되지 않았어요.</span></p>

  <section class="surface block pay" id="checkout" hidden><div class="surface-head"><h2>PRO 모의 결제</h2>${badge('estimate', '모의 · 실제 청구 없음')}<span class="grow"></span><button class="btn btn-ghost btn-sm" type="button" data-close>닫기</button></div>
    <div class="surface-body"><ol class="pay-steps" data-steps></ol><div data-step-body></div></div></section>

  <section class="surface block" id="voucher"><div class="surface-head"><h2>이용권 코드 등록</h2>${badge('estimate', '데모용 이용권')}</div><div class="surface-body">
    <p class="small muted">향후 외부 판매 채널에서 이용권을 구매한 뒤 이곳에서 등록하는 구조를 가정한 기능이에요. 지금은 <b>실제 판매 채널과 연결되어 있지 않고</b>, 아래 데모 코드만 확인해요.</p>
    <form class="pr-row" data-voucher><label class="sr-only" for="vcode">이용권 코드</label><input class="input" id="vcode" placeholder="이용권 코드 입력" autocomplete="off" maxlength="40" style="flex:1;min-width:200px"><button class="btn btn-primary" type="submit">${icon('check')}등록</button></form>
    <p class="small" data-vmsg role="status"></p>
    <p class="dim small">데모 코드: ${Object.entries(DEMO_VOUCHERS).map(([c, v]) => `<code>${c}</code> (${v.days}일)`).join(' · ')}</p></div></section>

  <h2 class="section-title" style="margin-top:28px">기능 비교</h2>
  <section class="surface"><div class="table-wrap"><table class="table plans">
    <thead><tr><th scope="col"><span class="sr-only">기능</span></th>${PLANS.map(p => `<th scope="col" class="${p.main ? 'main' : ''}"><div class="plan-h"><b lang="en">${p.name}</b><span>${p.ko}</span><strong class="num">${p.price}</strong></div></th>`).join('')}</tr></thead>
    <tbody>${ROWS.map(([label, vals]) => `<tr><th scope="row">${label}</th>${vals.map((v, i) => `<td class="${PLANS[i].main ? 'main' : ''}">${mark(v)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div></section>
  <p class="dim small" style="margin-top:8px">'체험'은 데모에서 제한 없이 써 볼 수 있다는 뜻이고, 정식 서비스에서는 FREE의 이용 범위가 제한될 수 있어요.</p>

  <h2 class="section-title" style="margin-top:28px">MeloMR 수익 구조</h2>
  <div class="biz">
    ${[['무료 서비스', '무료로 분석 · 재생 · 게임을 써 보며 서비스에 유입돼요.'], ['개인 PRO 월 구독', '개인 사용자가 맞춤형 편곡 · AI Coach · 녹음 관리를 월 9,900원에 이용해요.'], ['TEAM (교육기관)', '음악학원 · 강사 · 교육기관에 학생별 관리 서비스를 제공할 계획이에요 (출시 예정).'], ['부가 서비스 확장', '향후 교육용 맞춤 음악 콘텐츠와 부가 서비스로 확장할 계획이에요.']].map(([t, d], i) => `<div class="biz-item"><span class="biz-n">${i + 1}</span><div><b>${t}</b><p class="small muted">${d}</p></div></div>`).join('')}
  </div>
  <p class="note-line" style="margin-top:12px">${icon('info')}<span>아직 실제 매출 · 고객 수 · 전환율 등의 실적은 없어서 표시하지 않아요. 위 내용은 사업 계획이에요.</span></p>`;

  function status() {
    const a = getAccount(), box = $('[data-status]', el);
    box.innerHTML = a.plan === 'pro' ? `<div class="surface block pay-status"><div class="surface-body"><b>${icon('check')} 현재 PRO 이용 중 (데모)</b> ${a.source === 'voucher' ? badge('estimate', '데모 이용권') : badge('estimate', '모의 결제')}
      <p class="small">이용 기간 ${fmtDay(a.startedAt)} ~ ${fmtDay(a.expiresAt)} · 남은 기간 약 ${daysLeft(a)}일 ${a.canceledAt ? '· 해지 신청됨(만료일까지 이용, 자동 갱신 없음)' : ''}</p></div></div>` : `<div class="surface block pay-status"><div class="surface-body"><b>현재 FREE 이용 중</b><p class="small muted">PRO는 모의 결제 또는 데모 이용권 코드로 체험할 수 있어요. FREE에서도 데모의 모든 핵심 기능을 쓸 수 있어요.</p></div></div>`;
  }
  function open(n) { step = n; const sec = $('#checkout', el); sec.hidden = false; drawStep(); sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function drawStep() {
    $('[data-steps]', el).innerHTML = STEPS.map((s, i) => `<li class="${i === step ? 'cur' : i < step ? 'done' : ''}"><span>${i + 1}</span>${s}</li>`).join('');
    const a = getAccount(), b = $('[data-step-body]', el);
    const nav = (back, next, label = '다음') => `<div class="df-actions">${back ? '<button class="btn btn-ghost" type="button" data-prev>이전</button>' : ''}${next ? `<button class="btn btn-primary" type="button" data-next ${next === 'off' ? 'disabled' : ''}>${label}</button>` : ''}</div>`;
    const summary = `<dl class="kv pay-kv"><dt>상품명</dt><dd><b>MeloMR PRO</b></dd><dt>월 이용료</dt><dd class="num">9,900원</dd><dt>이용 기간</dt><dd>1개월</dd><dt>결제 유형</dt><dd>월 구독</dd><dt>최종 결제 예정 금액</dt><dd class="num"><b>9,900원</b> <span class="dim small">(모의 · 실제 청구 없음)</span></dd></dl>`;
    if (step === 0) b.innerHTML = `<p>선택한 요금제: <b>PRO — 개인 맞춤형 음악 서비스</b> (월 9,900원)</p><p class="small muted">PRO는 개인 사용자에게 가장 추천하는 요금제예요.</p>${nav(false, true)}`;
    else if (step === 1) b.innerHTML = `${summary}${nav(true, true)}`;
    else if (step === 2) b.innerHTML = `<ul class="pr-recent"><li>월 구독 상품이며 이용 기간은 1개월이에요.</li><li>이 데모에서는 자동 갱신과 실제 청구가 없어요. 구독 해지도 시뮬레이션이에요.</li><li>PRO 상태는 이 브라우저에만 저장돼요.</li></ul><label class="pr-check"><input type="checkbox" data-a1 ${agree1 ? 'checked' : ''}> 위 구독 조건을 확인했어요</label>${nav(true, agree1 ? true : 'off')}`;
    else if (step === 3) b.innerHTML = `<div class="locked-bar warn">${icon('alert')}<span><b>본 서비스는 대학 디지털 창업실무 과제용 프로토타입입니다. 실제 결제 및 금전 청구는 발생하지 않습니다.</b><br>실제 카드번호, 계좌번호, 비밀번호 및 금융 개인정보를 수집하지 않으며, 실제 결제 서비스와 연결되어 있지 않아요.</span></div><label class="pr-check"><input type="checkbox" data-a2 ${agree2 ? 'checked' : ''}> 모의 결제이며 실제 결제가 아님을 확인했어요</label>${nav(true, agree2 ? true : 'off')}`;
    else if (step === 4) b.innerHTML = `${summary}<p class="small muted">아래 버튼은 입력 없이 데모 상태만 PRO로 바꿔요. 어떤 결제 정보도 입력하지 않아요.</p><div class="df-actions"><button class="btn btn-ghost" type="button" data-prev>이전</button><button class="btn btn-primary" type="button" data-pay>${icon('pricing')}모의 결제 완료하기 (청구 없음)</button></div>`;
    else if (step === 5) b.innerHTML = `<p><b>${icon('check')} 모의 결제가 완료됐어요.</b> PRO 이용 상태(데모)가 활성화됐어요. 실제 청구는 발생하지 않았어요.</p>${nav(false, true, '이용권 · 구독 상태 보기')}`;
    else b.innerHTML = `<dl class="kv pay-kv"><dt>현재 요금제</dt><dd><b>${a.plan === 'pro' ? 'PRO (데모)' : 'FREE'}</b></dd><dt>이용 방식</dt><dd>${a.source === 'voucher' ? '데모 이용권 코드' : a.source === 'mock' ? '모의 결제' : '—'}</dd><dt>구독 시작일</dt><dd>${fmtDay(a.startedAt)}</dd><dt>이용 만료일</dt><dd>${fmtDay(a.expiresAt)} ${a.plan === 'pro' ? `(남은 약 ${daysLeft(a)}일)` : ''}</dd><dt>결제 내역</dt><dd>${a.payments.length ? a.payments.map(x => `${fmtDay(x.at)} · ${x.item} ${x.amount.toLocaleString()}원 (${x.note})`).join('<br>') : '없음'}</dd></dl><div class="df-actions"><a class="btn btn-primary" href="#/settings">${icon('settings')}Settings에서 구독 관리</a><a class="btn btn-secondary" href="#/studio">${icon('upload')}서비스 이용하기</a></div>`;
    $$('[data-prev]', b).forEach(x => x.onclick = () => { step--; drawStep(); });
    $$('[data-next]', b).forEach(x => x.onclick = () => { step++; drawStep(); });
    const c1 = $('[data-a1]', b); if (c1) c1.onchange = () => { agree1 = c1.checked; drawStep(); };
    const c2 = $('[data-a2]', b); if (c2) c2.onchange = () => { agree2 = c2.checked; drawStep(); };
    const pay = $('[data-pay]', b); if (pay) pay.onclick = () => { mockPay(); step = 5; status(); drawStep(); toast('모의 결제가 완료됐어요. (실제 청구 없음)'); };
  }
  $('[data-start-pro]', el).onclick = () => { agree1 = agree2 = false; open(0); };
  $('[data-close]', el).onclick = () => { $('#checkout', el).hidden = true; };
  $('[data-voucher]', el).onsubmit = e => { e.preventDefault(); const r = redeem($('#vcode', el).value); const m = $('[data-vmsg]', el); m.textContent = r.msg; m.style.color = r.ok ? 'var(--ok)' : 'var(--err)'; if (r.ok) { $('#vcode', el).value = ''; status(); toast('이용권을 등록했어요 (데모).'); } };
  status();
  const off = bus.on('account', status);
  return off;
}
