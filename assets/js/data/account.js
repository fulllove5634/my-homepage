/* =========================================================
   로컬 프로필 · 데모 구독 상태 (대학 창업과제용 프로토타입)
   - 실제 로그인 · 서버 인증 · 결제가 없어요. 모든 값은 이 브라우저의 localStorage에만 저장돼요.
   - 구독 상태는 데모용 로컬 상태이며 보안 인증 수단이 아니에요. 어떤 핵심 기능도 PRO 상태로 막지 않아요.
   - 이용권 코드는 데모용 고정 코드이며 실제 판매 채널과 연결되어 있지 않아요.
   ========================================================= */
import { bus } from '../store.js';
const KEY = 'melomr2.account';
export const PRO_PRICE = 9900, DAY = 86400000;
/* 데모용 이용권: 실제 판매 상품이 아님 */
export const DEMO_VOUCHERS = { 'MELOMR-DEMO-PRO30': { days: 30, label: '데모 이용권 30일' }, 'MELOMR-DEMO-PRO90': { days: 90, label: '데모 이용권 90일' } };
const blank = () => ({ v: 1, name: '', plan: 'free', source: null, startedAt: null, expiresAt: null, canceledAt: null, payments: [], vouchers: [], usedCodes: [] });
function read() { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return blank(); } }
function write(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* 저장 불가 환경 */ } bus.emit('account'); }
export function getAccount() {
  const a = read();
  if (a.plan === 'pro' && a.expiresAt && a.expiresAt < Date.now()) { a.plan = 'free'; a.source = null; a.expiredAt = a.expiresAt; }   // 만료되면 FREE로 표시
  return a;
}
export const isPro = () => getAccount().plan === 'pro';
export const daysLeft = a => (a.plan === 'pro' && a.expiresAt ? Math.max(0, Math.ceil((a.expiresAt - Date.now()) / DAY)) : 0);
export const fmtDay = t => (t ? new Date(t).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) : '—');
export function setName(name) { const a = read(); a.name = String(name || '').trim().slice(0, 20); write(a); }
/* 모의 결제 완료: 실제 청구 없음 */
export function mockPay() {
  const a = read(), now = Date.now(), base = a.plan === 'pro' && a.expiresAt > now ? a.expiresAt : now;
  a.plan = 'pro'; a.source = 'mock'; a.startedAt = a.startedAt && a.expiresAt > now ? a.startedAt : now; a.expiresAt = base + 30 * DAY; a.canceledAt = null;
  a.payments.unshift({ id: 'MOCK-' + now.toString(36).toUpperCase(), at: now, item: 'MeloMR PRO 월 구독', amount: PRO_PRICE, note: '모의 결제 · 실제 청구 없음' });
  write(a); return a;
}
export function redeem(code) {
  const c = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!c) return { ok: false, msg: '이용권 코드를 입력해 주세요.' };
  const v = DEMO_VOUCHERS[c];
  if (!v) return { ok: false, msg: '확인되지 않는 코드예요. 코드를 다시 확인해 주세요. (데모에서는 안내 문구의 데모 코드만 쓸 수 있어요.)' };
  const a = read();
  if (a.usedCodes.includes(c)) return { ok: false, msg: '이미 등록한 코드예요. 같은 코드는 한 번만 등록할 수 있어요.' };
  const now = Date.now(), base = a.plan === 'pro' && a.expiresAt > now ? a.expiresAt : now;
  a.plan = 'pro'; a.source = 'voucher'; a.startedAt = a.startedAt && a.expiresAt > now ? a.startedAt : now; a.expiresAt = base + v.days * DAY; a.canceledAt = null;
  a.usedCodes.push(c); a.vouchers.unshift({ code: c, at: now, label: v.label, days: v.days });
  write(a); return { ok: true, msg: `${v.label}을(를) 등록했어요. 만료일: ${fmtDay(a.expiresAt)}`, account: a };
}
/* 구독 해지 시뮬레이션: 만료일까지는 PRO 유지, 이후 자동 갱신 없음 */
export function cancelSub() { const a = read(); if (a.plan !== 'pro') return; a.canceledAt = Date.now(); write(a); }
export function toFree() { const a = read(); a.plan = 'free'; a.source = null; a.expiresAt = null; a.startedAt = null; a.canceledAt = null; write(a); }
export function resetDemo() { const a = read(); write({ ...blank(), name: a.name }); }
