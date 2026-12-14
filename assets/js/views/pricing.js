/* Pricing — 요금제 · 이용권 · 모의 결제 · 데모 이용권 등록 (한국어 · English · 中文 · 日本語)
   가격은 기존 홈페이지(https://fulllove5634.github.io/my-homepage/) 요금제 기준이에요.
   대학 디지털 창업실무 과제용 프로토타입: 실제 결제 · 금전 청구 · 금융정보 수집이 없어요. */
import { icon } from '../icons.js';
import { $, $$, esc, toast, badge } from '../ui.js';
import { bus } from '../store.js';
import { getAccount, mockPay, redeem, daysLeft, DEMO_VOUCHERS, PRODUCTS, ticketSongs } from '../data/account.js';
import { getLang, tr, fill, won } from '../i18n.js';

const L = (ko, en, zh, ja) => ({ ko, en, zh, ja });

/* ---------- 문구 ---------- */
const T = {
  h1: L('요금제 · 이용권', 'Plans & passes', '套餐与曲目券', '料金プラン・利用券'),
  lead: L('무료로 시작하고, 필요한 만큼만 고르세요. 모든 가격은 부가세 포함 원화(KRW)예요.',
    'Start free and pick only what you need. All prices are in Korean won (KRW), VAT included.',
    '免费开始，按需选择。所有价格以韩元（KRW）计，含增值税。',
    '無料で始めて、必要な分だけ選べます。価格はすべて韓国ウォン（KRW）・税込です。'),
  demoBadge: L('데모 · 모의 결제', 'Demo · mock checkout', '演示 · 模拟付款', 'デモ・模擬決済'),
  warn: L('<b>대학 디지털 창업실무 과제용 프로토타입이에요.</b> 실제 결제와 금전 청구는 발생하지 않고, 카드번호 · 계좌번호 · 비밀번호 등 금융정보를 받지 않아요. 구독 상태는 이 브라우저에만 저장되는 데모예요.',
    '<b>This is a prototype for a university startup course.</b> No real payment or charge ever happens, and no card numbers, bank accounts, passwords or other financial data are collected. Plan status is a demo saved only in this browser.',
    '<b>这是大学数字创业实务课题的原型。</b>不会产生任何真实付款或扣费，也不会收集卡号、账号、密码等金融信息。套餐状态仅为保存在本浏览器中的演示。',
    '<b>大学のデジタル起業実務課題のプロトタイプです。</b>実際の決済・請求は発生せず、カード番号・口座番号・パスワードなどの金融情報も受け取りません。プランの状態はこのブラウザにだけ保存されるデモです。'),
  cycleGroup: L('결제 주기', 'Billing cycle', '付款周期', '支払いサイクル'),
  cyMonth: L('월간', 'Monthly', '按月', '月額'),
  cySeason: L('시즌 (3개월)', 'Season (3 months)', '季度（3 个月）', 'シーズン（3か月）'),
  cyYear: L('연간 (2개월 무료)', 'Yearly (2 months free)', '按年（免 2 个月）', '年額（2か月分無料）'),
  uMonth: L(' / 월', ' / mo', ' / 月', ' / 月'),
  uSeason: L(' / 3개월', ' / 3 mo', ' / 3 个月', ' / 3か月'),
  uYear: L(' / 년', ' / yr', ' / 年', ' / 年'),
  uOnce: L(' / 1회', ' / once', ' / 次', ' / 1回'),
  perMonth: L('월 {p} 꼴', 'about {p}/mo', '约合每月 {p}', '月あたり約 {p}'),
  noRenew: L('자동 갱신 없음', 'no auto-renewal', '不自动续费', '自動更新なし'),
  best: L('추천', 'Popular', '推荐', 'おすすめ'),
  mine: L('이용 중', 'Current', '使用中', '利用中'),
  soon: L('출시 예정', 'Coming soon', '即将推出', '近日公開'),
  startFree: L('무료로 시작하기', 'Start free', '免费开始', '無料で始める'),
  buyPro: L('PRO 시작하기 (모의 결제)', 'Get PRO (mock checkout)', '开通 PRO（模拟付款）', 'PROを始める（模擬決済）'),
  buyTicket: L('이용권 구매 (모의 결제)', 'Buy pass (mock checkout)', '购买曲目券（模拟付款）', '利用券を購入（模擬決済）'),
  teamBtn: L('팀 기능 출시 예정', 'Team features coming soon', '团队功能即将推出', 'チーム機能は近日公開'),
  demoNote: L('발표 · 체험용 데모에서는 요금제와 관계없이 모든 핵심 기능을 그대로 써 볼 수 있어요. 아래 이용 범위(매달 1곡 · 하루 5회 등)는 정식 서비스 기준 계획이고, TEAM의 다중 사용자 기능은 아직 구현되지 않았어요.',
    'In this demo every core feature works regardless of plan. The limits below (1 song a month, 5 a day, etc.) are planned for the full service, and TEAM multi-user features are not built yet.',
    '在本演示中，无论哪种套餐都可以使用全部核心功能。下面的使用范围（每月 1 首、每天 5 次等）是正式服务的计划，TEAM 的多人功能尚未实现。',
    'このデモではプランに関係なく、主な機能をすべてお試しいただけます。下記の利用範囲（月1曲・1日5回など）は正式サービスの予定で、TEAMの複数ユーザー機能はまだ実装されていません。'),
  compare: L('기능 비교', 'Compare features', '功能对比', '機能比較'),
  feature: L('기능', 'Feature', '功能', '機能'),
  trialMeaning: L("'체험'은 데모에서 제한 없이 써 볼 수 있다는 뜻이고, 정식 서비스에서는 FREE의 이용 범위가 제한될 수 있어요.",
    '“Trial” means you can use it freely in the demo; in the full service FREE may be limited.',
    '“体验”表示在演示中可以不受限制地使用；正式服务中 FREE 的使用范围可能受限。',
    '「体験」はデモでは制限なく使えるという意味で、正式サービスではFREEの利用範囲が制限される場合があります。'),
  biz: L('MeloMR 수익 구조', 'MeloMR business model', 'MeloMR 盈利模式', 'MeloMRの収益構造'),
  bizNote: L('아직 실제 매출 · 고객 수 · 전환율 등의 실적은 없어서 표시하지 않아요. 위 내용은 사업 계획이에요.',
    'There are no real sales, customer or conversion figures yet, so none are shown. This is a business plan.',
    '目前还没有真实的销售额、客户数、转化率等业绩，因此不作展示。以上为商业计划。',
    '実際の売上・顧客数・転換率などの実績はまだないため表示していません。上記は事業計画です。'),
  vTitle: L('이용권 코드 등록', 'Redeem a pass code', '兑换券码', '利用券コードの登録'),
  vBadge: L('데모용 이용권', 'Demo pass', '演示券', 'デモ用利用券'),
  vDesc: L('향후 외부 판매 채널에서 이용권을 구매한 뒤 이곳에서 등록하는 구조를 가정한 기능이에요. 지금은 <b>실제 판매 채널과 연결되어 있지 않고</b>, 아래 데모 코드만 확인해요.',
    'This assumes passes will later be sold through an outside store and redeemed here. It is <b>not connected to any real store</b>; only the demo codes below work.',
    '此功能假设今后在外部销售渠道购买券后在此兑换。目前<b>未连接任何真实销售渠道</b>，只能验证下面的演示券码。',
    '今後、外部の販売チャネルで購入した利用券をここで登録する想定の機能です。現在は<b>実際の販売チャネルとはつながっておらず</b>、下記のデモコードのみ確認できます。'),
  vPh: L('이용권 코드 입력', 'Enter pass code', '输入券码', '利用券コードを入力'),
  vGo: L('등록', 'Redeem', '兑换', '登録'),
  vDemo: L('데모 코드', 'Demo codes', '演示券码', 'デモコード'),
  vDays: L('{n}일', '{n} days', '{n} 天', '{n}日'),
  vEmpty: L('이용권 코드를 입력해 주세요.', 'Please enter a pass code.', '请输入券码。', '利用券コードを入力してください。'),
  vUnknown: L('확인되지 않는 코드예요. 데모에서는 안내된 데모 코드만 쓸 수 있어요.', "That code isn't recognized. Only the demo codes shown work in this demo.", '无法识别该券码。演示中只能使用上面列出的演示券码。', '確認できないコードです。デモでは案内しているデモコードのみ使えます。'),
  vUsed: L('이미 등록한 코드예요. 같은 코드는 한 번만 등록할 수 있어요.', 'This code was already redeemed. Each code works once.', '该券码已兑换过，同一券码只能兑换一次。', 'すでに登録したコードです。同じコードは1回しか登録できません。'),
  vOk: L('PRO {n}일 이용권을 등록했어요 (데모). 만료일: {d}', 'Redeemed a {n}-day PRO pass (demo). Expires {d}.', '已兑换 PRO {n} 天券（演示）。到期日：{d}', 'PRO {n}日間の利用券を登録しました（デモ）。有効期限：{d}'),
  stPro: L('현재 PRO 이용 중 (데모)', 'You are on PRO (demo)', '当前使用 PRO（演示）', '現在PROを利用中（デモ）'),
  stFree: L('현재 FREE 이용 중', 'You are on FREE', '当前使用 FREE', '現在FREEを利用中'),
  stFreeD: L('PRO와 이용권은 모의 결제 또는 데모 이용권 코드로 체험할 수 있어요. FREE에서도 데모의 모든 핵심 기능을 쓸 수 있어요.',
    'Try PRO or a pass with the mock checkout or a demo code. All core demo features also work on FREE.',
    '可通过模拟付款或演示券码体验 PRO 和曲目券。FREE 也能使用演示中的全部核心功能。',
    'PROや利用券は、模擬決済またはデモ利用券コードで試せます。FREEでもデモの主な機能はすべて使えます。'),
  stPeriod: L('이용 기간 {a} ~ {b} · 남은 기간 약 {n}일', 'Period {a} – {b} · about {n} days left', '使用期限 {a} ~ {b} · 剩余约 {n} 天', '利用期間 {a} ～ {b} ・残り約 {n}日'),
  stCanceled: L('해지 신청됨 (만료일까지 이용, 자동 갱신 없음)', 'Canceled (active until expiry, no renewal)', '已申请解约（可用至到期，不自动续费）', '解約申請済み（期限まで利用可、自動更新なし）'),
  stTickets: L('남은 데모 이용권: 내 곡 {n}곡 분석', 'Demo passes left: {n} songs', '剩余演示曲目券：{n} 首', '残りのデモ利用券：{n}曲分'),
  srcVoucher: L('데모 이용권', 'Demo pass', '演示券', 'デモ利用券'),
  srcMock: L('모의 결제', 'Mock checkout', '模拟付款', '模擬決済'),
  /* 모의 결제 */
  coTitle: L('모의 결제', 'Mock checkout', '模拟付款', '模擬決済'),
  coBadge: L('모의 · 실제 청구 없음', 'Mock · no real charge', '模拟 · 不会真实扣费', '模擬・実際の請求なし'),
  close: L('닫기', 'Close', '关闭', '閉じる'),
  steps: [L('상품 선택', 'Choose', '选择商品', '商品選択'), L('상품 · 가격 확인', 'Price', '确认价格', '価格確認'), L('이용 조건', 'Terms', '使用条件', '利用条件'), L('모의 결제 안내', 'Notice', '模拟说明', '模擬決済の案内'), L('모의 결제', 'Pay (mock)', '模拟付款', '模擬決済'), L('완료', 'Done', '完成', '完了'), L('이용 상태', 'Status', '使用状态', '利用状況')],
  prev: L('이전', 'Back', '上一步', '戻る'),
  next: L('다음', 'Next', '下一步', '次へ'),
  chosen: L('선택한 상품', 'Selected', '已选商品', '選択した商品'),
  kName: L('상품명', 'Product', '商品名', '商品名'),
  kPrice: L('이용료', 'Price', '价格', '料金'),
  kPeriod: L('이용 기간', 'Period', '使用期限', '利用期間'),
  kType: L('결제 유형', 'Billing', '付款类型', '支払い方法'),
  kTotal: L('최종 결제 예정 금액', 'Total', '应付总额', 'お支払い予定額'),
  mockOnly: L('(모의 · 실제 청구 없음)', '(mock · no real charge)', '（模拟 · 不会真实扣费）', '（模擬・実際の請求なし）'),
  agree1: L('위 이용 조건을 확인했어요', 'I have read the terms above', '我已确认以上使用条件', '上記の利用条件を確認しました'),
  agree2: L('모의 결제이며 실제 결제가 아님을 확인했어요', 'I understand this is a mock checkout, not a real payment', '我已确认这是模拟付款，不是真实付款', '模擬決済であり、実際の決済ではないことを確認しました'),
  mockWarn: L('<b>본 서비스는 대학 디지털 창업실무 과제용 프로토타입입니다. 실제 결제 및 금전 청구는 발생하지 않습니다.</b><br>실제 카드번호, 계좌번호, 비밀번호 및 금융 개인정보를 수집하지 않으며, 실제 결제 서비스와 연결되어 있지 않아요.',
    '<b>This service is a prototype for a university startup course. No real payment or charge occurs.</b><br>No card numbers, bank accounts, passwords or financial personal data are collected, and no real payment service is connected.',
    '<b>本服务是大学数字创业实务课题的原型，不会产生真实付款或扣费。</b><br>不收集真实卡号、账号、密码及金融个人信息，也未连接真实支付服务。',
    '<b>本サービスは大学のデジタル起業実務課題のプロトタイプです。実際の決済・請求は発生しません。</b><br>実際のカード番号・口座番号・パスワードなどの金融個人情報は収集せず、実際の決済サービスとも接続していません。'),
  payHint: L('아래 버튼은 입력 없이 데모 상태만 바꿔요. 어떤 결제 정보도 입력하지 않아요.', 'The button below only changes the demo status. No payment details are entered.', '下方按钮只会更改演示状态，不会输入任何付款信息。', '下のボタンは入力なしでデモの状態だけを変えます。決済情報は一切入力しません。'),
  payBtn: L('모의 결제 완료하기 (청구 없음)', 'Complete mock checkout (no charge)', '完成模拟付款（不扣费）', '模擬決済を完了する（請求なし）'),
  done: L('모의 결제가 완료됐어요. 데모 이용 상태가 활성화됐고, 실제 청구는 발생하지 않았어요.', 'Mock checkout complete. The demo status is active and nothing was charged.', '模拟付款已完成。演示状态已开通，未产生真实扣费。', '模擬決済が完了しました。デモの利用状態が有効になり、実際の請求は発生していません。'),
  toStatus: L('이용 상태 보기', 'View status', '查看使用状态', '利用状況を見る'),
  toast: L('모의 결제가 완료됐어요. (실제 청구 없음)', 'Mock checkout complete (no charge).', '模拟付款已完成（未扣费）。', '模擬決済が完了しました（請求なし）。'),
  kPlan: L('현재 요금제', 'Current plan', '当前套餐', '現在のプラン'),
  kHow: L('이용 방식', 'Source', '开通方式', '利用方法'),
  kHist: L('결제 내역 (모의)', 'Payments (mock)', '付款记录（模拟）', '決済履歴（模擬）'),
  none: L('없음', 'None', '无', 'なし'),
  toSettings: L('Settings에서 구독 관리', 'Manage in Settings', '在 Settings 中管理', 'Settingsで管理'),
  toUse: L('서비스 이용하기', 'Use the service', '开始使用', 'サービスを使う')
};

/* ---------- 상품별 조건 ---------- */
const PROD = {
  pro_month: { name: L('MeloMR PRO 월간', 'MeloMR PRO Monthly', 'MeloMR PRO 按月', 'MeloMR PRO 月額'), period: L('1개월', '1 month', '1 个月', '1か月'), type: L('월 구독', 'Monthly subscription', '按月订阅', '月額サブスクリプション') },
  pro_season: { name: L('MeloMR PRO 시즌권', 'MeloMR PRO Season pass', 'MeloMR PRO 季度套餐', 'MeloMR PRO シーズンパス'), period: L('3개월', '3 months', '3 个月', '3か月'), type: L('1회 결제 · 자동 갱신 없음', 'One-time · no auto-renewal', '一次性付款 · 不自动续费', '一括払い・自動更新なし') },
  pro_year: { name: L('MeloMR PRO 연간', 'MeloMR PRO Yearly', 'MeloMR PRO 按年', 'MeloMR PRO 年額'), period: L('12개월', '12 months', '12 个月', '12か月'), type: L('연 구독 (2개월 무료)', 'Yearly subscription (2 months free)', '按年订阅（免 2 个月）', '年額サブスクリプション（2か月分無料）') },
  ticket5: { name: L('MeloMR 5곡 이용권', 'MeloMR 5-song pass', 'MeloMR 5 首曲目券', 'MeloMR 5曲利用券'), period: L('구매 후 30일', '30 days from purchase', '购买后 30 天', '購入後30日'), type: L('1회 구매 · 구독 아님', 'One-time purchase · no subscription', '一次性购买 · 非订阅', '1回購入・サブスクではありません') }
};
const TERMS = {
  pro_month: [L('월 구독 상품이며 이용 기간은 1개월이에요.', 'A monthly subscription for 1 month.', '按月订阅商品，使用期限为 1 个月。', '月額サブスクリプション商品で、利用期間は1か月です。')],
  pro_season: [L('공연 · 시험 준비 기간처럼 3개월만 필요할 때 쓰는 시즌권이에요. 자동 갱신이 없어요.', 'A 3-month season pass for a performance or exam period. It does not renew.', '适合演出、考试准备等只需 3 个月的季度套餐，不自动续费。', '発表会や試験の準備など、3か月だけ必要なときのシーズンパスです。自動更新はありません。')],
  pro_year: [L('연 구독 상품이며 월간 대비 2개월이 무료예요.', 'A yearly subscription; 2 months free compared with monthly.', '按年订阅商品，比按月便宜 2 个月。', '年額サブスクリプションで、月額に比べ2か月分が無料です。')],
  ticket5: [L('구독 없이 내 곡 5곡을 분석할 수 있는 이용권이에요 (곡당 980원).', 'Analyze 5 of your own songs without a subscription (₩980 per song).', '无需订阅即可分析 5 首自己的歌（每首 980 韩元）。', 'サブスクなしで自分の曲を5曲分析できる利用券です（1曲あたり980ウォン）。'), L('구매 후 30일 안에 사용해야 하고, 분석한 곡은 편곡 · 수정을 제한 없이 할 수 있어요.', 'Use within 30 days; songs you analyze can be arranged and edited without limit.', '须在购买后 30 天内使用，已分析的歌曲可不限次数改编和修改。', '購入後30日以内にご利用ください。分析した曲は編曲・修正を無制限に行えます。')]
};
const TERMS_ALL = [
  L('이 데모에서는 자동 갱신과 실제 청구가 없어요. 구독 해지도 시뮬레이션이에요.', 'In this demo there is no auto-renewal or real charge. Canceling is simulated too.', '本演示中没有自动续费和真实扣费，解约也是模拟的。', 'このデモでは自動更新や実際の請求はありません。解約もシミュレーションです。'),
  L('이용 상태는 이 브라우저에만 저장돼요.', 'Your status is saved only in this browser.', '使用状态仅保存在本浏览器中。', '利用状況はこのブラウザにだけ保存されます。')
];

/* ---------- 요금제 (가격: 기존 홈페이지 기준) ---------- */
const PLANS = [
  { id: 'free', name: 'FREE', sub: L('처음 써 보는 연주자', 'First-time players', '初次体验的演奏者', '初めて使う演奏者'), price: { month: 0, season: 0, year: 0 },
    points: [L('예시곡 분석 · 체험 무제한', 'Unlimited example songs', '示例曲无限体验', 'サンプル曲の分析・体験は無制限'), L('내 곡 분석 매달 1곡 (MP3 · WAV · MIDI)', '1 of your songs per month (MP3 · WAV · MIDI)', '每月分析 1 首自己的歌（MP3 · WAV · MIDI）', '自分の曲の分析は毎月1曲（MP3・WAV・MIDI）'), L('BPM · KEY · CHORD 기본 분석', 'Basic BPM · key · chord analysis', 'BPM · 调性 · 和弦基础分析', 'BPM・キー・コードの基本分析'), L('맞춤형 부분 편곡 하루 5회', '5 smart arrangements per day', '每天 5 次个性化局部改编', 'パーソナル部分編曲は1日5回'), L('코드 챌린지 게임', 'Chord Challenge game', '和弦挑战游戏', 'コードチャレンジゲーム')] },
  { id: 'pro', name: 'PRO', best: true, sub: L('꾸준히 연습하는 개인 연주자', 'Players who practice regularly', '坚持练习的个人演奏者', 'こつこつ練習する個人の演奏者'), price: { month: 9900, season: 26900, year: 99000 },
    points: [L('내 곡 분석 무제한', 'Unlimited song analysis', '无限分析自己的歌', '自分の曲の分析は無制限'), L('개인별 · 마디별 난이도 진단', 'Personal, bar-by-bar difficulty', '个人化 · 逐小节难度诊断', '個人別・小節別の難易度診断'), L('맞춤형 부분 편곡 무제한 · 편곡 전후 비교', 'Unlimited smart arrangements · before/after', '个性化局部改编不限次数 · 改编前后对比', 'パーソナル部分編曲は無制限・編曲前後の比較'), L('편곡본 MIDI 다운로드', 'Download arranged MIDI', '下载改编版 MIDI', '編曲版MIDIのダウンロード'), L('AI Coach (규칙 기반) · 연습 계획', 'AI Coach (rule-based) · practice plan', 'AI Coach（基于规则）· 练习计划', 'AI Coach（ルールベース）・練習プラン'), L('연주 녹음 · 연습 기록 관리', 'Recording · practice log', '演奏录音 · 练习记录', '演奏録音・練習記録の管理')] },
  { id: 'team', name: 'TEAM', soon: true, sub: L('동아리 · 밴드 최대 5명', 'Clubs and bands, up to 5 people', '社团 · 乐队，最多 5 人', 'サークル・バンド、最大5人'), price: { month: 39900, season: 107900, year: 399000 },
    points: [L('PRO 기능 × 5명 (출시 예정)', 'PRO × 5 people (coming soon)', '专业版功能 × 5 人（即将推出）', 'PRO機能 × 5人（近日公開）'), L('공유 프로젝트 (출시 예정)', 'Shared projects (coming soon)', '共享项目（即将推出）', '共有プロジェクト（近日公開）'), L('합주 파트 나누기 (출시 예정)', 'Split ensemble parts (coming soon)', '合奏分配声部（即将推出）', '合奏パートの振り分け（近日公開）'), L('6명 이상은 학교 · 학원 라이선스 문의', '6+ people: ask about a school license', '6 人以上请咨询学校·培训机构授权', '6人以上は学校・教室ライセンスをご相談ください')] },
  { id: 'ticket', name: L('5곡 이용권', '5-song pass', '5 首曲目券', '5曲利用券'), once: true, sub: L('구독 없이 필요할 때만 · 곡당 980원', 'No subscription · ₩980 per song', '无需订阅 · 每首 980 韩元', 'サブスクなしで必要なときだけ・1曲980ウォン'), price: { month: 4900, season: 4900, year: 4900 },
    points: [L('내 곡 5곡 분석', 'Analyze 5 of your songs', '分析 5 首自己的歌', '自分の曲を5曲分析'), L('그 곡은 편곡 · 수정 무제한', 'Unlimited arranging on those songs', '这些歌改编 · 修改不限次数', 'その曲は編曲・修正が無制限'), L('구매 후 30일 안에 사용', 'Use within 30 days', '购买后 30 天内有效', '購入後30日以内に利用')] }
];
const MONTHS = { month: 1, season: 3, year: 12 };

/* 비교표: 'Y' 포함 · 'N' 없음 · 'SOON' 출시 예정 · 그 밖에는 문구 */
const TRY = L('체험', 'Trial', '体验', '体験');
const ROWS = [
  [L('음악 업로드 · 재생 · 구간 반복', 'Upload · playback · A-B loop', '上传 · 播放 · 区间循环', 'アップロード・再生・区間リピート'), ['Y', 'Y', 'Y', 'Y']],
  [L('내 곡 분석 (BPM · KEY · CHORD)', 'Your songs analyzed (BPM · key · chords)', '分析自己的歌（BPM · 调性 · 和弦）', '自分の曲の分析（BPM・キー・コード）'), [L('매달 1곡', '1 / month', '每月 1 首', '毎月1曲'), L('무제한', 'Unlimited', '不限', '無制限'), L('무제한', 'Unlimited', '不限', '無制限'), L('5곡', '5 songs', '5 首', '5曲')]],
  [L('개인별 · 마디별 난이도', 'Personal bar-by-bar difficulty', '个人化逐小节难度', '個人別・小節別の難易度'), [L('기본', 'Basic', '基础', '基本'), 'Y', 'Y', 'Y']],
  [L('맞춤형 부분 편곡 · 전후 비교', 'Smart arrangement · before/after', '个性化局部改编 · 前后对比', 'パーソナル部分編曲・前後比較'), [L('하루 5회', '5 / day', '每天 5 次', '1日5回'), L('무제한', 'Unlimited', '不限', '無制限'), L('무제한', 'Unlimited', '不限', '無制限'), L('그 곡 무제한', 'Unlimited on those', '这些歌不限', 'その曲は無制限')]],
  [L('편곡본 MIDI 다운로드', 'Arranged MIDI download', '改编版 MIDI 下载', '編曲版MIDIダウンロード'), [TRY, 'Y', 'Y', 'Y']],
  [L('AI Coach (규칙 기반) · 연습 계획', 'AI Coach (rule-based) · plan', 'AI Coach（基于规则）· 练习计划', 'AI Coach（ルールベース）・練習プラン'), [TRY, 'Y', 'Y', 'Y']],
  [L('연습 모드 (속도 · 메트로놈 · 반복)', 'Practice mode (speed · metronome · loop)', '练习模式（速度 · 节拍器 · 循环）', '練習モード（速度・メトロノーム・リピート）'), ['Y', 'Y', 'Y', 'Y']],
  [L('연주 녹음 · 연습 기록', 'Recording · practice log', '演奏录音 · 练习记录', '演奏録音・練習記録'), [TRY, 'Y', 'Y', 'Y']],
  [L('코드 챌린지 게임', 'Chord Challenge game', '和弦挑战游戏', 'コードチャレンジゲーム'), ['Y', 'Y', 'Y', 'Y']],
  [L('공유 프로젝트 · 합주 파트 나누기', 'Shared projects · ensemble parts', '共享项目 · 合奏声部', '共有プロジェクト・合奏パート'), ['N', 'N', 'SOON', 'N']]
];
const BIZ = [
  [L('무료 서비스', 'Free tier', '免费服务', '無料サービス'), L('무료로 분석 · 재생 · 게임을 써 보며 서비스에 유입돼요.', 'Users discover the service through free analysis, playback and the game.', '用户通过免费的分析、播放和游戏了解服务。', '無料の分析・再生・ゲームでサービスに触れてもらいます。')],
  [L('개인 PRO 구독', 'Personal PRO', '个人 PRO 订阅', '個人向けPRO'), L('월 9,900원 · 3개월 시즌권 26,900원 · 연 99,000원으로 맞춤형 편곡 · AI Coach · 녹음 관리를 이용해요.', '₩9,900/month, ₩26,900 for a 3-month season or ₩99,000/year for arrangement, AI Coach and recording.', '每月 9,900 韩元、3 个月季度 26,900 韩元或每年 99,000 韩元，使用个性化改编、AI Coach 与录音管理。', '月額9,900ウォン・3か月シーズン26,900ウォン・年額99,000ウォンで、編曲・AI Coach・録音管理を利用します。')],
  [L('5곡 이용권', '5-song pass', '5 首曲目券', '5曲利用券'), L('구독이 부담스러운 사용자를 위해 4,900원(곡당 980원)으로 필요할 때만 구매해요.', 'For people who don’t want a subscription: ₩4,900 (₩980 per song), bought only when needed.', '面向不想订阅的用户：4,900 韩元（每首 980 韩元），按需购买。', 'サブスクが負担な方向けに、4,900ウォン（1曲980ウォン）で必要なときだけ購入します。')],
  [L('TEAM (동아리 · 교육)', 'TEAM (clubs · education)', 'TEAM（社团 · 教育）', 'TEAM（サークル・教育）'), L('동아리 · 밴드 · 학원에 월 39,900원(최대 5명)으로 제공할 계획이에요 (출시 예정).', 'Planned for clubs, bands and academies at ₩39,900/month for up to 5 people (coming soon).', '计划以每月 39,900 韩元（最多 5 人）提供给社团、乐队和培训机构（即将推出）。', 'サークル・バンド・音楽教室向けに月額39,900ウォン（最大5人）で提供予定です（近日公開）。')]
];

export function render(el) {
  let cycle = 'month', step = 0, agree1 = false, agree2 = false, prodKey = 'pro_month';
  const name = p => tr(p.name);
  const unit = p => (p.id === 'free' ? '' : p.once ? tr(T.uOnce) : tr(T[{ month: 'uMonth', season: 'uSeason', year: 'uYear' }[cycle]]));
  const fmtDay = t => (t ? new Date(t).toLocaleDateString({ ko: 'ko-KR', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' }[getLang()], { year: 'numeric', month: 'long', day: 'numeric' }) : '—');
  const mark = v => v === 'Y' ? `<span class="yes">${icon('check')}<span class="sr-only">✓</span></span>` : v === 'N' ? '<span class="dim">—</span>' : v === 'SOON' ? `<span class="chip" data-tone="idle">${tr(T.soon)}</span>` : `<span class="small">${esc(tr(v))}</span>`;

  function cardsHtml() {
    const a = getAccount();
    return PLANS.map(p => {
      const price = p.price[cycle];
      const sub = [tr(p.sub)];
      if (!p.once && p.id !== 'free' && cycle !== 'month') sub.push(fill(tr(T.perMonth), { p: won(Math.round(price / MONTHS[cycle] / 10) * 10) }));
      if (!p.once && p.id !== 'free' && cycle === 'season') sub.push(tr(T.noRenew));
      const cur = (p.id === 'pro' && a.plan === 'pro') || (p.id === 'free' && a.plan !== 'pro');
      const btn = p.id === 'free' ? `<a class="btn btn-secondary" href="#/studio">${icon('upload')}${tr(T.startFree)}</a>`
        : p.id === 'pro' ? `<button class="btn btn-primary" type="button" data-buy="pro_${cycle}">${icon('pricing')}${tr(T.buyPro)}</button>`
        : p.id === 'ticket' ? `<button class="btn btn-secondary" type="button" data-buy="ticket5">${icon('pricing')}${tr(T.buyTicket)}</button>`
        : `<button class="btn btn-secondary" type="button" disabled>${tr(T.teamBtn)}</button>`;
      return `<section class="plan-card${p.best ? ' main' : ''}">
        ${p.best ? `<span class="plan-flag">${tr(T.best)}</span>` : ''}
        <div class="pc-top"><b lang="${typeof p.name === 'string' ? 'en' : ''}">${esc(name(p))}</b>${cur ? `<span class="chip" data-tone="ok">${tr(T.mine)}</span>` : p.soon ? `<span class="chip" data-tone="idle">${tr(T.soon)}</span>` : ''}</div>
        <strong class="num">${p.id === 'free' ? won(0) : won(price)}<small class="pc-unit">${unit(p)}</small></strong>
        <p class="pc-who">${sub.map(esc).join(' · ')}</p>
        <ul>${p.points.map(x => `<li>${icon('check')}<span>${esc(tr(x))}</span></li>`).join('')}</ul>
        ${btn}
      </section>`;
    }).join('');
  }
  function tableHtml() {
    return `<thead><tr><th scope="col"><span class="sr-only">${tr(T.feature)}</span></th>${PLANS.map(p => `<th scope="col" class="${p.best ? 'main' : ''}"><div class="plan-h"><b>${esc(name(p))}</b><strong class="num">${p.id === 'free' ? won(0) : won(p.price[cycle])}<small>${unit(p)}</small></strong></div></th>`).join('')}</tr></thead>
    <tbody>${ROWS.map(([label, vals]) => `<tr><th scope="row">${esc(tr(label))}</th>${vals.map((v, i) => `<td class="${PLANS[i].best ? 'main' : ''}">${mark(v)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  }

  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Pricing</div><h1>${tr(T.h1)}</h1><p>${tr(T.lead)}</p></div>
    <div class="actions">${badge('estimate', tr(T.demoBadge))}</div>
  </div>
  <div class="locked-bar warn" role="note">${icon('alert')}<span>${tr(T.warn)}</span></div>
  <div data-status></div>

  <div class="seg pr-cycle" role="group" aria-label="${tr(T.cycleGroup)}">
    ${['month', 'season', 'year'].map(c => `<button type="button" data-cycle="${c}" aria-pressed="${c === cycle}">${tr(T[{ month: 'cyMonth', season: 'cySeason', year: 'cyYear' }[c]])}</button>`).join('')}
  </div>
  <div class="plan-cards four" data-cards>${cardsHtml()}</div>
  <p class="note-line" style="margin-top:12px">${icon('info')}<span>${tr(T.demoNote)}</span></p>

  <section class="surface block pay" id="checkout" hidden><div class="surface-head"><h2>${tr(T.coTitle)}</h2>${badge('estimate', tr(T.coBadge))}<span class="grow"></span><button class="btn btn-ghost btn-sm" type="button" data-close>${tr(T.close)}</button></div>
    <div class="surface-body"><ol class="pay-steps" data-steps></ol><div data-step-body></div></div></section>

  <section class="surface block" id="voucher"><div class="surface-head"><h2>${tr(T.vTitle)}</h2>${badge('estimate', tr(T.vBadge))}</div><div class="surface-body">
    <p class="small muted">${tr(T.vDesc)}</p>
    <form class="pr-row" data-voucher><label class="sr-only" for="vcode">${tr(T.vTitle)}</label><input class="input" id="vcode" placeholder="${tr(T.vPh)}" autocomplete="off" maxlength="40" style="flex:1;min-width:200px"><button class="btn btn-primary" type="submit">${icon('check')}${tr(T.vGo)}</button></form>
    <p class="small" data-vmsg role="status"></p>
    <p class="dim small">${tr(T.vDemo)}: ${Object.entries(DEMO_VOUCHERS).map(([c, v]) => `<code>${c}</code> (PRO ${fill(tr(T.vDays), { n: v.days })})`).join(' · ')}</p></div></section>

  <h2 class="section-title" style="margin-top:28px">${tr(T.compare)}</h2>
  <section class="surface"><div class="table-wrap"><table class="table plans" data-table>${tableHtml()}</table></div></section>
  <p class="dim small" style="margin-top:8px">${tr(T.trialMeaning)}</p>

  <h2 class="section-title" style="margin-top:28px">${tr(T.biz)}</h2>
  <div class="biz">
    ${BIZ.map(([t, d], i) => `<div class="biz-item"><span class="biz-n">${i + 1}</span><div><b>${esc(tr(t))}</b><p class="small muted">${esc(tr(d))}</p></div></div>`).join('')}
  </div>
  <p class="note-line" style="margin-top:12px">${icon('info')}<span>${tr(T.bizNote)}</span></p>`;

  function bindBuy() { $$('[data-buy]', el).forEach(b => b.onclick = () => { prodKey = b.dataset.buy; agree1 = agree2 = false; open(0); }); }
  function redrawPlans() { $('[data-cards]', el).innerHTML = cardsHtml(); $('[data-table]', el).innerHTML = tableHtml(); bindBuy(); }
  $$('[data-cycle]', el).forEach(b => b.onclick = () => { cycle = b.dataset.cycle; $$('[data-cycle]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); redrawPlans(); });

  function status() {
    const a = getAccount(), box = $('[data-status]', el), n = ticketSongs(a);
    const tk = n ? `<p class="small">${fill(tr(T.stTickets), { n })} ${badge('estimate', tr(T.srcMock))}</p>` : '';
    box.innerHTML = a.plan === 'pro'
      ? `<div class="surface block pay-status"><div class="surface-body"><b>${icon('check')} ${tr(T.stPro)}</b> ${a.source === 'voucher' ? badge('estimate', tr(T.srcVoucher)) : badge('estimate', tr(T.srcMock))}
        <p class="small">${fill(tr(T.stPeriod), { a: fmtDay(a.startedAt), b: fmtDay(a.expiresAt), n: daysLeft(a) })}${a.canceledAt ? ' · ' + tr(T.stCanceled) : ''}</p>${tk}</div></div>`
      : `<div class="surface block pay-status"><div class="surface-body"><b>${tr(T.stFree)}</b><p class="small muted">${tr(T.stFreeD)}</p>${tk}</div></div>`;
    redrawPlans();
  }
  function open(n) { step = n; const sec = $('#checkout', el); sec.hidden = false; drawStep(); sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function drawStep() {
    const P = PROD[prodKey], amount = PRODUCTS[prodKey].amount;
    $('[data-steps]', el).innerHTML = T.steps.map((s, i) => `<li class="${i === step ? 'cur' : i < step ? 'done' : ''}"><span>${i + 1}</span>${tr(s)}</li>`).join('');
    const a = getAccount(), b = $('[data-step-body]', el);
    const nav = (back, next, label = tr(T.next)) => `<div class="df-actions">${back ? `<button class="btn btn-ghost" type="button" data-prev>${tr(T.prev)}</button>` : ''}${next ? `<button class="btn btn-primary" type="button" data-next ${next === 'off' ? 'disabled' : ''}>${label}</button>` : ''}</div>`;
    const summary = `<dl class="kv pay-kv"><dt>${tr(T.kName)}</dt><dd><b>${tr(P.name)}</b></dd><dt>${tr(T.kPrice)}</dt><dd class="num">${won(amount)}</dd><dt>${tr(T.kPeriod)}</dt><dd>${tr(P.period)}</dd><dt>${tr(T.kType)}</dt><dd>${tr(P.type)}</dd><dt>${tr(T.kTotal)}</dt><dd class="num"><b>${won(amount)}</b> <span class="dim small">${tr(T.mockOnly)}</span></dd></dl>`;
    if (step === 0) b.innerHTML = `<p>${tr(T.chosen)}: <b>${tr(P.name)}</b> (${won(amount)})</p>${nav(false, true)}`;
    else if (step === 1) b.innerHTML = `${summary}${nav(true, true)}`;
    else if (step === 2) b.innerHTML = `<ul class="pr-recent">${[...TERMS[prodKey], ...TERMS_ALL].map(x => `<li>${tr(x)}</li>`).join('')}</ul><label class="pr-check"><input type="checkbox" data-a1 ${agree1 ? 'checked' : ''}> ${tr(T.agree1)}</label>${nav(true, agree1 ? true : 'off')}`;
    else if (step === 3) b.innerHTML = `<div class="locked-bar warn">${icon('alert')}<span>${tr(T.mockWarn)}</span></div><label class="pr-check"><input type="checkbox" data-a2 ${agree2 ? 'checked' : ''}> ${tr(T.agree2)}</label>${nav(true, agree2 ? true : 'off')}`;
    else if (step === 4) b.innerHTML = `${summary}<p class="small muted">${tr(T.payHint)}</p><div class="df-actions"><button class="btn btn-ghost" type="button" data-prev>${tr(T.prev)}</button><button class="btn btn-primary" type="button" data-pay>${icon('pricing')}${tr(T.payBtn)}</button></div>`;
    else if (step === 5) b.innerHTML = `<p><b>${icon('check')} ${tr(T.done)}</b></p>${nav(false, true, tr(T.toStatus))}`;
    else {
      const n = ticketSongs(a);
      b.innerHTML = `<dl class="kv pay-kv"><dt>${tr(T.kPlan)}</dt><dd><b>${a.plan === 'pro' ? 'PRO (demo)' : 'FREE'}</b>${n ? ` · ${fill(tr(T.stTickets), { n })}` : ''}</dd><dt>${tr(T.kHow)}</dt><dd>${a.source === 'voucher' ? tr(T.srcVoucher) : a.source === 'mock' || n ? tr(T.srcMock) : '—'}</dd><dt>${tr(T.kPeriod)}</dt><dd>${a.plan === 'pro' ? fill(tr(T.stPeriod), { a: fmtDay(a.startedAt), b: fmtDay(a.expiresAt), n: daysLeft(a) }) : '—'}</dd><dt>${tr(T.kHist)}</dt><dd>${a.payments.length ? a.payments.map(x => `${fmtDay(x.at)} · ${esc(x.item)} ${won(x.amount)}`).join('<br>') : tr(T.none)}</dd></dl><div class="df-actions"><a class="btn btn-primary" href="#/settings">${icon('settings')}${tr(T.toSettings)}</a><a class="btn btn-secondary" href="#/studio">${icon('upload')}${tr(T.toUse)}</a></div>`;
    }
    $$('[data-prev]', b).forEach(x => x.onclick = () => { step--; drawStep(); });
    $$('[data-next]', b).forEach(x => x.onclick = () => { step++; drawStep(); });
    const c1 = $('[data-a1]', b); if (c1) c1.onchange = () => { agree1 = c1.checked; drawStep(); };
    const c2 = $('[data-a2]', b); if (c2) c2.onchange = () => { agree2 = c2.checked; drawStep(); };
    const pay = $('[data-pay]', b); if (pay) pay.onclick = () => { mockPay(prodKey); step = 5; status(); drawStep(); toast(tr(T.toast)); };
  }
  $('[data-close]', el).onclick = () => { $('#checkout', el).hidden = true; };
  $('[data-voucher]', el).onsubmit = e => {
    e.preventDefault();
    const r = redeem($('#vcode', el).value), m = $('[data-vmsg]', el);
    m.textContent = r.ok ? fill(tr(T.vOk), { n: r.account.vouchers[0].days, d: fmtDay(r.account.expiresAt) }) : tr(T[{ empty: 'vEmpty', unknown: 'vUnknown', used: 'vUsed' }[r.why] || 'vUnknown']);
    m.style.color = r.ok ? 'var(--ok)' : 'var(--err)';
    if (r.ok) { $('#vcode', el).value = ''; status(); toast(m.textContent); }
  };
  status();
  const off = bus.on('account', status);
  return off;
}
