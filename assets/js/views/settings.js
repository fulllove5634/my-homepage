/* Settings — 일반 설정 · 저장 데이터 관리 · 고급 시스템 정보(접기)
   브라우저 지원 여부(API가 있는지)와 실제 작동 여부(직접 시험해 본 결과)를 나눠서 보여 줍니다. */
import { icon } from '../icons.js';
import { $, paintRange, toast, dialog, fmtBytes } from '../ui.js';
import { settings, setSetting, resetSettings } from '../store.js';
import { player } from '../player/player.js';
import { db, storageEstimate } from '../data/db.js';
import { session, bus } from '../store.js';
import { getAccount, setName, cancelSub, toFree, resetDemo, daysLeft, fmtDay } from '../data/account.js';
import { currentProfile } from './difficulty.js';
import { LEVELS, EXPERIENCE, WEAK } from '../analysis/difficulty.js';
import { LANGS, getLang, setLang } from '../i18n.js';

const API = () => {
  const w = window;
  return [
    { id: 'audio', name: 'Web Audio', why: '음원 디코딩 · 재생', has: !!(w.AudioContext || w.webkitAudioContext) },
    { id: 'file', name: 'File API', why: '음악 파일 읽기', has: !!(w.File && w.Blob && Blob.prototype.arrayBuffer) },
    { id: 'idb', name: 'IndexedDB', why: '프로젝트 저장', has: !!w.indexedDB },
    { id: 'worker', name: 'Web Worker', why: '무거운 계산을 따로 처리', has: !!w.Worker },
    { id: 'wasm', name: 'WebAssembly', why: '고급 분석 확장용 (현재 분석은 사용하지 않음)', has: typeof w.WebAssembly === 'object' },
    { id: 'mic', name: '마이크 녹음', why: '연주 녹음 (Practice)', has: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && w.MediaRecorder) }
  ];
};

/* 실제로 작동하는지 직접 시험 (지원한다고 해도 사생활 보호 모드 등에서 막힐 수 있음) */
async function probe(id) {
  try {
    if (id === 'audio') { const AC = window.AudioContext || window.webkitAudioContext; const c = new OfflineAudioContext(1, 64, 22050); const b = c.createBuffer(1, 64, 22050); return !!(AC && b.length === 64); }
    if (id === 'file') { const t = await new Blob(['ok']).arrayBuffer(); return t.byteLength === 2; }
    if (id === 'idb') { await db.list(); return true; }
    if (id === 'worker') { const u = URL.createObjectURL(new Blob(['postMessage(2+2)'], { type: 'text/javascript' })); const w = new Worker(u); const r = await new Promise((res, rej) => { w.onmessage = e => res(e.data); w.onerror = rej; setTimeout(() => rej(new Error('timeout')), 2000); }); w.terminate(); URL.revokeObjectURL(u); return r === 4; }
    if (id === 'wasm') { const m = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); return !!m; }
    if (id === 'mic') return null; // 권한 요청이 필요해 자동으로 시험하지 않음
  } catch { return false; }
  return null;
}

function acctHtml() {
  const a = getAccount(), pr = currentProfile(), pro = a.plan === 'pro', weak = WEAK.filter(w => pr.weak && pr.weak[w.id]).map(w => w.ko);
  return `<section class="surface" id="account">
    <div class="surface-head"><h2>내 프로필 · 구독 상태</h2><span class="chip" data-tone="idle">로컬 프로필 · 데모</span></div>
    <div class="set-row"><div><b>사용자 표시 이름</b><small>이 브라우저에만 저장돼요. 실제 회원가입 · 로그인이 아니에요.</small></div><div class="row"><input class="input" data-name maxlength="20" placeholder="게스트" value="${a.name.replace(/"/g, '&quot;')}" aria-label="표시 이름"><button class="btn btn-secondary btn-sm" type="button" data-savename>저장</button></div></div>
    <div class="set-row"><div><b>개인 연주 프로필</b><small>${LEVELS.find(l => l.id === pr.level).ko} · 경험 ${EXPERIENCE.find(e => e.id === pr.experience).ko}${weak.length ? ' · 어려운 요소: ' + weak.join(', ') : ''} — 난이도 분석 · AI Coach에 같이 쓰여요.</small></div><a class="btn btn-ghost btn-sm" href="#/analysis">Analysis에서 바꾸기</a></div>
    <div class="set-row"><div><b>현재 이용 요금제: ${pro ? 'PRO (데모)' : 'FREE'}</b><small>구독 시작일 ${fmtDay(a.startedAt)} · 이용 만료일 ${fmtDay(a.expiresAt)}${pro ? ` (남은 약 ${daysLeft(a)}일)` : ''}${a.canceledAt ? ' · 해지 신청됨(자동 갱신 없음)' : ''}</small></div><a class="btn btn-secondary btn-sm" href="#/pricing">요금제 · 모의 결제</a></div>
    <div class="set-row"><div><b>모의 결제 내역</b><small>${a.payments.length ? a.payments.map(x => `${fmtDay(x.at)} · ${x.item} ${x.amount.toLocaleString()}원 (${x.note})`).join('<br>') : '없음'}</small></div></div>
    <div class="set-row"><div><b>이용권 등록 내역</b><small>${a.vouchers.length ? a.vouchers.map(x => `${fmtDay(x.at)} · ${x.code} · ${x.label}`).join('<br>') : '없음'}</small></div></div>
    <div class="set-row"><div><b>구독 관리 (시뮬레이션)</b><small>실제 결제가 없으므로 해지 · 전환은 이 브라우저의 데모 상태만 바꿔요.</small></div><div class="row"><button class="btn btn-ghost btn-sm" type="button" data-cancel ${pro && !a.canceledAt ? '' : 'disabled'}>구독 해지</button><button class="btn btn-ghost btn-sm" type="button" data-free ${pro ? '' : 'disabled'}>FREE로 전환</button><button class="btn btn-ghost btn-sm danger-t" type="button" data-resetdemo>데모 상태 초기화</button></div></div>
    <p class="dim small" style="padding:0 18px 14px">이 구독 상태는 데모용 로컬 상태예요. 실제 회원 계정 · 서버 보안 · 결제 보안은 구축되어 있지 않으며, 보안 인증 수단이 아니에요. 프로젝트와 녹음은 이 브라우저에만 저장돼요.</p>
  </section>`;
}

export function render(el) {
  const rows = API();
  el.innerHTML = `
  <div class="view-head"><div><div class="eyebrow">Settings</div><h1>환경 설정</h1><p>설정과 프로젝트는 이 기기의 브라우저에만 저장돼요.</p></div></div>
  <div class="settings">
    ${acctHtml()}
    <section class="surface">
      <div class="surface-head"><h2>화면</h2></div>
      <div class="set-row"><div><b>작업 패널 기본 상태</b><small>PC 화면에서 Studio · Analysis · Arrange · AI Coach를 열 때 오른쪽 패널을 펼쳐 둡니다.</small></div>
        <label class="switch"><input type="checkbox" data-set="panelOpen" ${settings.panelOpen ? 'checked' : ''}><span class="track"></span><span class="sr-only">작업 패널 펼쳐 두기</span></label></div>
      <div class="set-row"><div><b>재생 위치 따라가기</b><small>재생 중 파형 · 피아노롤이 재생 위치를 따라 자동으로 넘어가요.</small></div>
        <label class="switch"><input type="checkbox" data-set="follow" ${settings.follow ? 'checked' : ''}><span class="track"></span><span class="sr-only">재생 위치 따라가기</span></label></div>
      <div class="set-row"><div><b>움직임 줄이기</b><small>화면 전환과 패널 애니메이션을 꺼요. 기기의 '동작 줄이기' 설정도 자동으로 따라요.</small></div>
        <label class="switch"><input type="checkbox" data-set="reduceMotion" ${settings.reduceMotion ? 'checked' : ''}><span class="track"></span><span class="sr-only">움직임 줄이기</span></label></div>
      <div class="set-row"><div><b>언어 · Language</b><small>상단 메뉴 · Home · 요금제는 한국어 · English · 中文 · 日本語로 볼 수 있어요. 나머지 화면은 아직 한국어로만 제공돼요.</small></div>
        <select class="select set-select" aria-label="언어 · Language" data-lang>${LANGS.map(l => `<option value="${l.id}" ${l.id === getLang() ? 'selected' : ''}>${l.label}</option>`).join('')}</select></div>
    </section>
    <section class="surface">
      <div class="surface-head"><h2>소리</h2></div>
      <div class="set-row"><div><b>플레이어 볼륨</b><small>하단 플레이어의 기본 볼륨이에요.</small></div>
        <div class="row set-vol"><input class="range" type="range" min="0" max="1" step="0.01" value="${settings.volume}" data-vol aria-label="플레이어 볼륨"><span class="num" data-vol-out>${Math.round(settings.volume * 100)}%</span></div></div>
      <div class="set-row"><div><b>아이폰에서 소리가 안 나요</b><small>무음 모드(벨소리 스위치)를 끄고 볼륨을 올려 주세요. 일부 iOS 버전은 무음 모드에서 웹 오디오 소리를 내지 않아요.</small></div></div>
    </section>
    <section class="surface">
      <div class="surface-head"><h2>저장 데이터</h2></div>
      <div class="set-row"><div><b>저장 공간</b><small data-usage>확인 중…</small></div><a class="btn btn-ghost btn-sm" href="#/library">${icon('library')}Library 열기</a></div>
      <div class="set-row"><div><b>MeloMR 2.0 설정 초기화</b><small>패널 · 볼륨 · 움직임 설정만 기본값으로 돌려요. 저장한 프로젝트, 게임 최고 기록, 이전 홈페이지 데이터는 그대로 둬요.</small></div>
        <button class="btn btn-ghost btn-sm" type="button" data-reset>${icon('back')}설정 초기화</button></div>
      <div class="set-row"><div><b>저장한 프로젝트 모두 삭제</b><small>이 기기에 저장한 프로젝트와 원본 파일 사본을 모두 지워요. 설정 · 게임 기록은 지우지 않아요.</small></div>
        <button class="btn btn-ghost btn-sm danger-t" type="button" data-wipe>${icon('trash')}모두 삭제</button></div>
    </section>
    <details class="surface adv">
      <summary><span><b>고급 · 시스템 정보</b><small>브라우저 기능 지원과 실제 작동 여부</small></span>${icon('chevronDown')}</summary>
      <div class="adv-body">
        <p class="small muted">'지원'은 브라우저에 기능이 있는지, '작동'은 지금 이 브라우저에서 직접 시험해 본 결과예요. 사생활 보호 모드 등에서는 지원해도 작동하지 않을 수 있어요.</p>
        <div class="table-wrap"><table class="table sys">
          <thead><tr><th>기능</th><th>용도</th><th>지원</th><th>작동</th></tr></thead>
          <tbody>${rows.map(r => `<tr><td><b>${r.name}</b></td><td class="dim">${r.why}</td><td>${r.has ? '<span class="ok-t">지원</span>' : '<span class="no-t">미지원</span>'}</td><td data-probe="${r.id}"><span class="dim">${r.has ? '확인 중…' : '—'}</span></td></tr>`).join('')}</tbody>
        </table></div>
        <dl class="kv sys-kv">
          <dt>오디오 샘플레이트</dt><dd class="num">${player.ctx ? player.ctx.sampleRate + ' Hz' : '재생 · 파일 열기 후 확인'}</dd>
          <dt>기기 메모리(추정)</dt><dd class="num">${navigator.deviceMemory ? navigator.deviceMemory + 'GB 이상' : '브라우저가 알려 주지 않음'}</dd>
          <dt>화면</dt><dd class="num">${innerWidth}×${innerHeight} · ${devicePixelRatio}x</dd>
        </dl>
      </div>
    </details>
  </div>`;

  const again = () => render(el);
  $('[data-savename]', el).onclick = () => { setName($('[data-name]', el).value); toast('표시 이름을 저장했어요.'); };
  $('[data-cancel]', el).onclick = () => { cancelSub(); toast('구독 해지를 시뮬레이션했어요. 만료일까지 이용할 수 있어요.'); again(); };
  $('[data-free]', el).onclick = () => { toFree(); toast('FREE 요금제로 전환했어요.'); again(); };
  $('[data-resetdemo]', el).onclick = async () => { const ok = await dialog({ title: '데모 상태를 초기화할까요?', body: '<p>요금제 · 모의 결제 내역 · 이용권 등록 내역이 초기화돼요. 프로젝트와 녹음은 지워지지 않아요.</p>', actions: [{ label: '초기화', value: true, kind: 'primary' }] }); if (ok) { resetDemo(); toast('데모 상태를 초기화했어요.'); again(); } };
  const ls = el.querySelector('[data-lang]'); if (ls) ls.onchange = () => setLang(ls.value);
  el.querySelectorAll('[data-set]').forEach(inp => inp.onchange = () => { setSetting(inp.dataset.set, inp.checked); toast('설정을 저장했어요.'); });
  const vol = $('[data-vol]', el), out = $('[data-vol-out]', el);
  paintRange(vol);
  vol.addEventListener('input', () => { player.setVolume(+vol.value); paintRange(vol); out.textContent = Math.round(vol.value * 100) + '%'; });
  $('[data-reset]', el).onclick = async () => {
    const ok = await dialog({ title: '설정을 초기화할까요?', body: '<p>패널 · 볼륨 · 움직임 설정이 기본값으로 돌아가요. 저장한 프로젝트와 게임 최고 기록은 지워지지 않아요.</p>', actions: [{ label: '초기화', value: true, kind: 'primary' }] });
    if (!ok) return;
    resetSettings(); player.applyVolume(); player.emit(); toast('설정을 초기화했어요.'); render(el);
  };
  $('[data-wipe]', el).onclick = async () => {
    let n = 0; try { n = (await db.list()).length; } catch (e) { toast(e.message); return; }
    if (!n) { toast('저장한 프로젝트가 없어요.'); return; }
    const ok = await dialog({ title: `저장한 프로젝트 ${n}개를 모두 삭제할까요?`, body: '<p>되돌릴 수 없어요. 내 컴퓨터에 있는 원래 파일은 지워지지 않아요.</p>', actions: [{ label: '모두 삭제', value: true, kind: 'danger' }] });
    if (!ok) return;
    try { await db.clear(); localStorage.removeItem('melomr2.lastProject'); if (session.project && session.project.savedAt) { session.project.savedAt = null; bus.emit('project'); } toast('저장한 프로젝트를 모두 삭제했어요.'); usage(); }
    catch (e) { toast(e.message); }
  };
  async function usage() {
    const u = $('[data-usage]', el); if (!u) return;
    let n = null; try { n = (await db.list()).length; } catch { /* 무시 */ }
    const est = await storageEstimate();
    u.textContent = `${n === null ? '저장소를 열 수 없어요' : `저장한 프로젝트 ${n}개`}${est && est.quota ? ` · 이 사이트 사용량 ${fmtBytes(est.usage)} / 사용 가능 약 ${fmtBytes(est.quota)}` : ''}`;
  }
  usage();
  rows.forEach(async r => {
    if (!r.has) return;
    const ok = await probe(r.id), td = el.querySelector(`[data-probe="${r.id}"]`); if (!td) return;
    td.innerHTML = ok === null ? '<span class="dim">권한이 필요해 시험 안 함</span>' : ok ? '<span class="ok-t">작동</span>' : '<span class="no-t">작동 안 함</span>';
  });
}
