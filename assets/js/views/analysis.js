/* =========================================================
   Analysis — 음악 분석 대시보드
   1) 음원 분석: STEP 03에서 연결. 지금은 "분석 전" 상태만 표시 (임의 수치 없음)
   2) 코드 진행 분석: 기존 홈페이지 기능을 옮긴 것. 코드 이름을 입력받아 규칙으로 계산 (기호 기반)
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, soon, empty, toast } from '../ui.js';
import { session, bus } from '../store.js';
import { sharedSelection } from '../ui/flow.js';
import { fmtPrecise } from '../ui.js';
import { player } from '../player/player.js';
import { createChordSource } from '../player/synth-source.js';
import { analyze, difficulty, suggestions, parseProgression, detectKey, NAMES, KEY_ORDER, EXAMPLES, FN_LABEL, FN_DESC } from '../theory/chords.js';

const METRICS = [
  { id: 'bpm', en: 'BPM', ko: '빠르기' }, { id: 'key', en: 'Key', ko: '조성' }, { id: 'ts', en: 'Time Signature', ko: '박자' }, { id: 'dur', en: 'Duration', ko: '길이' },
  { id: 'chords', en: 'Chord Progression', ko: '코드 진행' }, { id: 'density', en: 'Note Density', ko: '음표 밀도' }, { id: 'dyn', en: 'Dynamic Range', ko: '셈여림 범위' }, { id: 'diff', en: 'Performance Difficulty', ko: '연주 난이도' }
];
/* 분석 없이도 알 수 있는 값: 실제 재생 시간(모든 파일), MIDI 파일에 기록된 템포 · 박자 · 조표.
   음원(MP3 · WAV)의 BPM · 조성 · 박자는 분석 엔진이 생기기 전까지 비워 둡니다. */
function metricValue(id) {
  const p = session.project; if (!p) return null;
  if (id === 'dur') return { v: fmtPrecise(p.info.duration, 1), src: '파일 실제 길이' };
  if (p.kind !== 'midi') return null;
  const m = p.midi;
  if (id === 'bpm' && !m.tempos[0].implied) return { v: Math.round(m.tempos[0].bpm * 10) / 10 + (m.tempos.length > 1 ? '*' : ''), src: m.tempos.length > 1 ? `MIDI 기록값 · 템포 ${m.tempos.length}번 변화` : 'MIDI 파일 기록값' };
  if (id === 'ts' && m.timeSignatures.length) return { v: `${m.timeSignatures[0].num}/${m.timeSignatures[0].den}`, src: 'MIDI 파일 기록값' };
  if (id === 'key' && m.keySignatures.length) return { v: m.keySignatures[0].name.replace(' major', '').replace(' minor', 'm'), src: 'MIDI 조표 기록값 (분석 아님)' };
  return null;
}

/* 화면을 오가도 입력 내용을 유지 (새로고침하면 초기화) */
const S = { example: 'ballad', text: EXAMPLES[0].chords.join(' '), key: 'auto', bpm: 76, inst: 'piano', sel: 0, orig: null, result: null, error: '' };
const SRC_ID = 'progression';


function compute() {
  const { chords, bad } = parseProgression(S.text);
  if (bad.length) { S.error = `인식하지 못한 코드: ${bad.slice(0, 5).join(', ')} — 예) C, Am, F#m, Bb7, Cmaj7, Dm7b5, Gsus4, Cadd9`; S.result = null; return; }
  if (!chords.length) { S.error = '코드를 하나 이상 입력해 주세요.'; S.result = null; return; }
  if (chords.length > 32) { S.error = '한 번에 32마디까지 분석할 수 있어요.'; S.result = null; return; }
  const bpm = Math.round(+S.bpm);
  if (!(bpm >= 40 && bpm <= 220)) { S.error = 'BPM은 40~220 사이로 입력해 주세요.'; S.result = null; return; }
  S.error = '';
  const auto = S.key === 'auto', key = auto ? detectKey(chords) : +S.key;
  const an = chords.map(c => analyze(c, key));
  const diff = difficulty(chords, S.inst);
  S.result = { chords, key, auto, bpm, an, diff, avg: diff.reduce((a, d) => a + d.score, 0) / diff.length };
  if (S.sel >= chords.length) S.sel = 0;
}

export function render(el) {
  if (!S.result && !S.error) compute();

  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Analysis</div><h1>음악 분석</h1>
      <p>값마다 출처를 표시해요. 아직 측정하지 않은 값은 비워 두고 임의로 채우지 않아요.</p></div>
    <div class="actions"><button class="btn btn-secondary btn-sm" type="button" data-jump>${icon('analysis')}코드 진행 분석으로 이동</button></div>
  </div>
  <div class="legend-badges source-legend">${badge('live', '실제 측정 · 파일 기록값')}<span class="dim small">파일에서 직접 읽은 값</span>${badge('estimate')}<span class="dim small">규칙 · 모델로 추정</span>${badge('symbolic')}<span class="dim small">입력한 코드 이름으로 계산</span></div>
  ${sharedSelection('분석할 구간')}

  <section class="surface block">
    <div class="surface-head"><h2>음원 · MIDI 분석</h2><span class="grow"></span>
      <span class="chip" data-tone="${session.project ? 'warn' : 'idle'}">${session.project ? '분석 전' : '분석할 파일 없음'}</span></div>
    <div class="metrics">
      ${METRICS.map(m => { const v = metricValue(m.id); return `<div class="metric${v ? ' has' : ''}"><span class="metric-en" lang="en">${m.en}</span><span class="metric-ko">${m.ko}</span><b class="metric-val num">${v ? esc(v.v) : '—'}</b><span class="metric-foot">${v ? `${badge('live', '기록값')} ${esc(v.src)}` : session.project ? '분석 기능 준비 중' : '파일 없음'}</span></div>`; }).join('')}
    </div>
    <div class="analysis-wide">
      <div class="aw"><h3>구간별 난이도</h3>${empty({ ico: 'gauge', title: '분석 후 이용 가능', text: '음원 · MIDI를 분석해 구간마다 연주 난이도를 그래프로 보여 줄 예정이에요. 지금은 임의의 값을 표시하지 않아요.', compact: true, extra: badge('soon') })}</div>
      <div class="aw"><h3>음악 구조</h3>${empty({ ico: 'layers', title: '분석 후 이용 가능', text: '전주 · 절 · 후렴 같은 구조 구분을 보여 줄 예정이에요.', compact: true, extra: badge('soon') })}</div>
    </div>
    <p class="note-line block-foot">${icon('info')}<span>${session.project ? (session.project.kind === 'midi' ? 'MIDI 파일에 기록된 템포 · 박자 · 조표는 분석 결과가 아니라 파일에 적힌 값이에요. 음악 분석 기능은 준비 중이에요.' : '이 음원의 BPM · 조성 · 박자는 음원 분석 기능이 준비되면 표시돼요. 그 전에는 비워 둬요.') : '<a href="#/studio">Studio</a>에서 음악 파일을 불러오면 이곳에서 파일 정보와 이후 분석 결과를 볼 수 있어요.'}</span></p>
  </section>

  <section class="surface block" id="progression">
    <div class="surface-head"><h2>코드 진행 분석</h2>${badge('symbolic')}<span class="grow"></span><span class="dim small">코드 이름 입력 · 음원 분석과 별개</span></div>
    <div class="surface-body">
      <p class="muted small" style="margin-bottom:14px">코드 이름을 입력하면 음악 이론 규칙으로 화성 기능과 조성을 계산하고, 마디별 연주 난이도를 추정합니다. 음원을 듣고 분석하는 기능이 아닙니다.</p>
      <form class="prog-form" data-form novalidate>
        <div class="field f-ex"><label for="pgEx">예시 진행</label>
          <select class="select" id="pgEx">${EXAMPLES.map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join('')}<option value="custom">직접 입력</option></select></div>
        <div class="field f-ch"><label for="pgText">코드 (마디 순서, 공백으로 구분)</label>
          <input class="input" id="pgText" autocomplete="off" spellcheck="false" placeholder="C G Am F" value="${esc(S.text)}"></div>
        <div class="field f-key"><label for="pgKey">조성</label>
          <select class="select" id="pgKey"><option value="auto">자동 추정</option>${KEY_ORDER.map(k => `<option value="${k}">${NAMES[k]} major</option>`).join('')}</select></div>
        <div class="field f-bpm"><label for="pgBpm">BPM</label><input class="input num" id="pgBpm" type="number" inputmode="numeric" min="40" max="220" value="${S.bpm}"></div>
        <div class="field f-inst"><span class="label">난이도 기준</span>
          <div class="seg" role="group" aria-label="난이도 기준 악기">
            <button type="button" data-inst="piano" aria-pressed="${S.inst === 'piano'}">피아노</button>
            <button type="button" data-inst="guitar" aria-pressed="${S.inst === 'guitar'}">기타</button>
          </div></div>
        <div class="f-go"><button class="btn btn-primary" type="submit">${icon('analysis')}분석하기</button></div>
      </form>
      <p class="form-err" data-err role="alert"></p>
      <div data-result></div>
    </div>
  </section>`;

  $('[data-jump]', el).onclick = () => { const t = $('#progression', el); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('#pgText', el).focus({ preventScroll: true }); };
  $('#pgEx', el).value = S.example;
  $('#pgKey', el).value = String(S.key);

  const run = () => { compute(); drawResult(); bus.emit('panel'); };
  $('#pgEx', el).onchange = e => {
    S.example = e.target.value; const ex = EXAMPLES.find(x => x.id === S.example);
    if (ex) { S.text = ex.chords.join(' '); S.bpm = ex.bpm; S.key = 'auto'; $('#pgText', el).value = S.text; $('#pgBpm', el).value = S.bpm; $('#pgKey', el).value = 'auto'; S.orig = null; S.sel = 0; run(); }
  };
  $('#pgText', el).oninput = () => { S.example = 'custom'; $('#pgEx', el).value = 'custom'; };
  $$('[data-inst]', el).forEach(b => b.onclick = () => { S.inst = b.dataset.inst; $$('[data-inst]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); run(); });
  $('[data-form]', el).onsubmit = e => {
    e.preventDefault();
    S.text = $('#pgText', el).value; S.key = $('#pgKey', el).value; S.bpm = $('#pgBpm', el).value; S.orig = null;
    run(); if (S.result) toast(`${S.result.chords.length}마디를 분석했어요.`);
  };

  function drawResult() {
    $('[data-err]', el).textContent = S.error;
    const box = $('[data-result]', el), R = S.result;
    if (!R) { box.innerHTML = empty({ ico: 'analysis', title: '분석 결과 없음', text: '코드를 입력하고 분석하기를 눌러 주세요.', compact: true }); return; }
    const isCur = player.source && player.source.id === SRC_ID;
    box.innerHTML = `
      <div class="prog-summary">
        <div><span>조성</span><b>${NAMES[R.key]} major</b>${R.auto ? badge('estimate', '자동 추정') : badge('symbolic', '직접 지정')}</div>
        <div><span>마디</span><b class="num">${R.chords.length}</b>${badge('symbolic', '입력값')}</div>
        <div><span>BPM</span><b class="num">${R.bpm}</b>${badge('symbolic', '입력값')}</div>
        <div><span>평균 난이도</span><b class="num">${R.avg.toFixed(1)}<small>/10</small></b>${badge('estimate')}</div>
        <div class="prog-play">
          <button class="btn btn-secondary" type="button" data-play>${icon(isCur && player.state === 'playing' ? 'pause' : 'play')}<span>${isCur && player.state === 'playing' ? '일시정지' : '미리듣기'}</span></button>
          ${badge('synth')}
        </div>
      </div>
      <div class="bars-wrap">
        <div class="bars" style="--n:${R.chords.length}" role="listbox" aria-label="마디 선택">
          ${R.chords.map((c, i) => `
          <button class="bar fn-${R.an[i].fn}" type="button" role="option" aria-selected="${i === S.sel}" data-bar="${i}">
            <span class="bar-no num">${i + 1}</span>
            <b class="bar-chord">${esc(c)}</b>
            <span class="bar-rn">${esc(R.an[i].rn)}</span>
            <span class="bar-fn">${FN_LABEL[R.an[i].fn]}</span>
          </button>`).join('')}
        </div>
        <div class="heat" style="--n:${R.chords.length}" aria-label="마디별 난이도 (추정)">
          ${R.diff.map((d, i) => `<span class="heat-cell" style="--h:${d.score / 10}" title="${i + 1}마디 난이도 ${d.score}"><span class="num">${d.score.toFixed(1)}</span></span>`).join('')}
        </div>
      </div>
      <div class="prog-legend">
        ${Object.keys(FN_LABEL).map(k => `<span><i class="sw fn-${k}"></i>${FN_LABEL[k]} · ${FN_DESC[k]}</span>`).join('')}
        <span><i class="sw heat-sw"></i>난이도 (0~10, 추정)</span>
      </div>`;
    $$('[data-bar]', box).forEach(b => b.onclick = () => { S.sel = +b.dataset.bar; $$('[data-bar]', box).forEach(x => x.setAttribute('aria-selected', String(x === b))); bus.emit('panel'); openPanelOnSmall(); });
    $('[data-play]', box).onclick = togglePlay;
    markPlaying();
  }

  function togglePlay() {
    const R = S.result; if (!R) return;
    const sig = R.chords.join(' ') + '@' + R.bpm;
    if (player.source && player.source.id === SRC_ID && player.source.sig === sig) { player.toggle(); return; }
    const src = createChordSource({ title: (EXAMPLES.find(x => x.id === S.example)?.title || '내 코드 진행') + ` · ${R.chords.length}마디`, chords: R.chords, bpm: R.bpm });
    src.id = SRC_ID; src.sig = sig;
    player.load(src); player.play();
  }
  let lastBar = -2, lastState = '';
  function markPlaying() {
    const box = $('[data-result]', el); if (!box || !S.result) return;
    const ours = player.source && player.source.id === SRC_ID;
    const bar = ours && player.state === 'playing' ? Math.floor(player.time() / player.source.barSec) : -1;
    if (bar !== lastBar) { $$('[data-bar]', box).forEach(b => b.classList.toggle('playing', +b.dataset.bar === bar)); lastBar = bar; }
    if (player.state !== lastState) {
      lastState = player.state; const btn = $('[data-play]', box);
      if (btn) { const p = ours && player.state === 'playing'; btn.innerHTML = `${icon(p ? 'pause' : 'play')}<span>${p ? '일시정지' : '미리듣기'}</span>`; }
    }
  }
  const off = player.on(markPlaying);
  S.redraw = () => { $('#pgText', el).value = S.text; $('#pgEx', el).value = S.example; drawResult(); bus.emit('panel'); };
  drawResult();
  return () => { off(); S.redraw = null; };
}

function openPanelOnSmall() {
  if (matchMedia('(max-width:1199px)').matches) document.getElementById('panelBtn')?.click();
}

/* 오른쪽 패널: 선택한 마디의 상세 분석 */
export function panel(el) {
  const R = S.result;
  if (!R) { el.innerHTML = `<section class="psec">${empty({ ico: 'analysis', title: '선택한 마디 없음', text: '코드 진행을 분석한 뒤 마디를 누르면 상세 정보가 표시됩니다.', compact: true })}</section>`; return; }
  const i = S.sel, c = R.chords[i], a = R.an[i], d = R.diff[i], subs = suggestions(c, R.key);
  el.innerHTML = `
  <section class="psec">
    <h3>선택한 마디<span class="grow"></span>${badge('symbolic')}</h3>
    <div class="sel-chord"><b>${esc(c)}</b><span class="num">${i + 1}마디</span></div>
    <dl class="kv">
      <dt>로마숫자</dt><dd>${esc(a.rn)}</dd>
      <dt>화성 기능</dt><dd><i class="sw fn-${a.fn}"></i> ${FN_LABEL[a.fn]}</dd>
      <dt>조성 기준</dt><dd>${NAMES[R.key]} major${R.auto ? ' (추정)' : ''}</dd>
    </dl>
    <p style="margin-top:10px">${esc(a.note || FN_DESC[a.fn])}</p>
  </section>
  <section class="psec">
    <h3>연주 난이도<span class="grow"></span>${badge('estimate')}</h3>
    <div class="score-line"><b class="num">${d.score.toFixed(1)}</b><span>/ 10 · ${S.inst === 'piano' ? '피아노' : '기타'} 기준</span></div>
    <div class="meter"><span style="width:${d.score * 10}%"></span></div>
    ${d.why.length ? `<ul class="why">${d.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p>특별히 어려운 요소가 없는 마디예요.</p>'}
    <p class="dim small" style="margin-top:8px">검은 건반 수, 화음 구성음 수, 앞 마디와의 손 이동 거리로 계산한 규칙 기반 점수입니다.</p>
  </section>
  <section class="psec">
    <h3>대리 코드 후보<span class="grow"></span>${badge('symbolic', '규칙표')}</h3>
    <ul class="subs">${subs.map(s => `<li><button class="sub" type="button" data-sub="${esc(s.c)}"><b>${esc(s.c)}</b><span>${esc(s.easy)}</span><small>${esc(s.term)}</small></button></li>`).join('')}</ul>
    <div class="row" style="margin-top:10px"><button class="btn btn-ghost btn-sm" type="button" data-revert ${S.orig ? '' : 'disabled'}>원래 진행으로 되돌리기</button></div>
    <p class="dim small" style="margin-top:8px">후보를 누르면 이 마디에 적용하고 다시 분석해요. 음원 기반 맞춤 편곡(Arrange)은 준비 중이에요.</p>
  </section>`;
  el.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => {
    const chords = [...R.chords]; if (!S.orig) S.orig = S.text;
    chords[i] = b.dataset.sub; S.text = chords.join(' '); S.example = 'custom';
    compute(); refreshView(); toast(`${i + 1}마디를 ${b.dataset.sub}(으)로 바꿨어요.`);
  });
  const rv = el.querySelector('[data-revert]');
  rv.onclick = () => { if (!S.orig) return; S.text = S.orig; S.orig = null; compute(); refreshView(); toast('원래 진행으로 되돌렸어요.'); };
}
function refreshView() {
  // 화면 전체를 다시 만들지 않고 결과 영역과 패널만 갱신 (스크롤 위치 유지)
  if (S.redraw) S.redraw(); else bus.emit('panel');
}
