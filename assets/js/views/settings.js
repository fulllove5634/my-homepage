/* Settings — 이 기기에 저장되는 환경 설정과 브라우저 지원 확인 */
import { icon } from '../icons.js';
import { $, paintRange, toast, soon } from '../ui.js';
import { settings, setSetting, resetSettings } from '../store.js';
import { player } from '../player/player.js';

function support() {
  const w = window;
  return [
    ['Web Audio (재생 · 분석)', !!(w.AudioContext || w.webkitAudioContext), '재생과 분석에 필요'],
    ['파일 읽기 (File API)', !!(w.File && w.FileReader && w.Blob), '음원 열기에 필요'],
    ['IndexedDB (기기 안 저장)', !!w.indexedDB, '라이브러리 저장에 필요 (STEP 02)'],
    ['마이크 녹음', !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && w.MediaRecorder), '연주 녹음에 필요 (STEP 08)'],
    ['Web Worker (백그라운드 계산)', !!w.Worker, '분석 중 화면 멈춤 방지 (STEP 03)'],
    ['WebAssembly', typeof w.WebAssembly === 'object', '음원 분석 모델 실행 (STEP 03)']
  ];
}

export function render(el) {
  const rows = support();
  el.innerHTML = `
  <div class="view-head"><div><div class="eyebrow">Settings</div><h1>환경 설정</h1><p>설정은 이 기기의 브라우저에만 저장됩니다.</p></div></div>
  <div class="settings">
    <section class="surface">
      <div class="surface-head"><h2>화면</h2></div>
      <div class="set-row"><div><b>작업 패널 기본 상태</b><small>PC 화면에서 Studio · Analysis · Arrange · AI Coach를 열 때 오른쪽 패널을 펼쳐 둡니다.</small></div>
        <label class="switch"><input type="checkbox" data-set="panelOpen" ${settings.panelOpen ? 'checked' : ''}><span class="track"></span><span class="sr-only">작업 패널 펼쳐 두기</span></label></div>
      <div class="set-row"><div><b>움직임 줄이기</b><small>화면 전환과 패널 애니메이션을 끕니다. 기기 설정의 '동작 줄이기'도 자동으로 따릅니다.</small></div>
        <label class="switch"><input type="checkbox" data-set="reduceMotion" ${settings.reduceMotion ? 'checked' : ''}><span class="track"></span><span class="sr-only">움직임 줄이기</span></label></div>
      <div class="set-row"><div><b>언어</b><small>한국어로 제공합니다. 영어 · 중국어는 2.0 정식 출시 때 다시 지원할 예정입니다 (이전 홈페이지는 3개 언어 지원).</small></div>
        <select class="select set-select" aria-label="언어" disabled><option>한국어</option></select></div>
    </section>
    <section class="surface">
      <div class="surface-head"><h2>소리</h2></div>
      <div class="set-row"><div><b>플레이어 볼륨</b><small>하단 플레이어의 기본 볼륨입니다.</small></div>
        <div class="row set-vol"><input class="range" type="range" min="0" max="1" step="0.01" value="${settings.volume}" data-vol aria-label="플레이어 볼륨"><span class="num" data-vol-out>${Math.round(settings.volume * 100)}%</span></div></div>
      <div class="set-row"><div><b>입력 장치 (마이크)</b><small>연주 녹음 기능과 함께 제공됩니다.</small></div>${soon(8)}</div>
    </section>
    <section class="surface">
      <div class="surface-head"><h2>브라우저 지원</h2><span class="grow"></span><span class="dim small">지금 이 브라우저 기준</span></div>
      <ul class="support">${rows.map(([n, ok, why]) => `<li><span class="sup-ico ${ok ? 'ok' : 'no'}">${icon(ok ? 'check' : 'x')}</span><b>${n}</b><small>${why}</small><span class="${ok ? 'ok-t' : 'no-t'}">${ok ? '지원' : '미지원'}</span></li>`).join('')}</ul>
      ${rows.some(r => !r[1]) ? `<p class="note-line set-warn">${icon('alert')}<span>지원하지 않는 기능이 있어요. 최신 Chrome, Edge, Safari, Firefox를 권장합니다.</span></p>` : ''}
    </section>
    <section class="surface">
      <div class="surface-head"><h2>데이터</h2></div>
      <div class="set-row"><div><b>MeloMR 2.0 설정 초기화</b><small>이 기기에 저장된 2.0 설정만 지웁니다. 게임 최고 기록과 이전 홈페이지 데이터는 그대로 둡니다.</small></div>
        <button class="btn btn-ghost btn-sm" type="button" data-reset>${icon('trash')}초기화</button></div>
    </section>
  </div>`;

  el.querySelectorAll('[data-set]').forEach(inp => inp.onchange = () => { setSetting(inp.dataset.set, inp.checked); toast('설정을 저장했어요.'); });
  const vol = $('[data-vol]', el), out = $('[data-vol-out]', el);
  paintRange(vol);
  vol.addEventListener('input', () => { player.setVolume(+vol.value); paintRange(vol); out.textContent = Math.round(vol.value * 100) + '%'; });
  $('[data-reset]', el).onclick = () => {
    if (!confirm('MeloMR 2.0 설정을 초기화할까요?')) return;
    resetSettings(); player.applyVolume(); player.emit(); toast('설정을 초기화했어요.');
    render(el);
  };
}
