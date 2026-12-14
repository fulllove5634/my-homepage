/* =========================================================
   Practice — 연습 모드
   지금 작동: Studio에서 고른 A-B 구간 반복 재생 (같은 프로젝트 · 같은 플레이어)
   준비 중: 재생 속도 · 메트로놈 · 원곡/편곡 비교 · 녹음 · 연습 기록
   선택 구간(session.project.selection)과 이후 연습 기록(session.project.practice)을 그대로 이어서 씁니다.
   ========================================================= */
import { icon } from '../icons.js';
import { $, esc, soon, empty, badge, fmtPrecise } from '../ui.js';
import { session } from '../store.js';
import { player } from '../player/player.js';
import { attachSource, isProjectPlaying, setSelection } from '../data/project.js';

export function render(el) {
  const p = session.project, s = p && p.selection, dur = p ? p.info.duration : 0;
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Practice</div><h1>연습 모드</h1>
      <p>어려운 구간만 잘라 반복하고, 속도를 낮춰 익힌 뒤, 내 연주를 녹음해 개선점을 확인해요.</p></div>
  </div>

  <section class="surface block">
    <div class="surface-head"><h2>연습 구간</h2>${s ? badge('live', '이용 가능') : ''}<span class="grow"></span><a class="btn btn-ghost btn-sm" href="#/studio">${icon('studio')}Studio에서 구간 고르기</a></div>
    <div class="surface-body">
      ${p ? `
      <div class="ab-view" aria-label="곡 전체에서 선택 구간의 위치">
        <div class="ab-bar">${s ? `<span class="ab-fill" style="left:${s.a / dur * 100}%;width:${(s.b - s.a) / dur * 100}%"><i>A</i><i>B</i></span>` : ''}</div>
        <div class="ab-scale num"><span>0:00</span><span>${fmtPrecise(dur, 0)}</span></div>
      </div>
      <div class="ab-facts">
        <div><span>프로젝트</span><b>${esc(p.name)}</b></div>
        <div><span>A (시작)</span><b class="num">${s ? fmtPrecise(s.a, 2) : '—'}</b></div>
        <div><span>B (끝)</span><b class="num">${s ? fmtPrecise(s.b, 2) : '—'}</b></div>
        <div><span>길이</span><b class="num">${s ? (s.b - s.a).toFixed(2) + '초' : '—'}</b></div>
      </div>
      ${s ? '' : `<p class="note-line" style="margin-top:12px">${icon('info')}<span>아직 구간을 고르지 않았어요. Studio의 파형이나 피아노롤을 끌어서 연습할 구간을 골라 주세요.</span></p>`}`
      : empty({ ico: 'practice', title: '연습할 음악이 없어요', text: 'Studio에서 음악 파일을 불러오고 연습할 구간을 골라 주세요.', extra: `<a class="btn btn-primary" href="#/studio" style="margin-top:8px">${icon('upload')}음악 불러오기</a>` })}
    </div>
  </section>

  ${planCard(p)}

  <section class="surface block">
    <div class="surface-head"><h2>연습 도구</h2></div>
    <div class="practice-controls">
      <div class="pc live">
        <span class="pc-label">${icon('repeat')}<span><b>A-B 구간 반복</b><small>선택 구간을 하단 플레이어에서 계속 반복해요</small></span></span>
        <button class="btn ${s ? 'btn-primary' : 'btn-secondary'}" type="button" data-ab ${s ? '' : 'disabled'} aria-pressed="false">${icon('play')}<span>구간 반복 시작</span></button>
        ${s ? badge('live', '이용 가능') : '<span class="dim small">구간을 먼저 골라 주세요</span>'}
      </div>
      <div class="pc"><span class="pc-label">${icon('clock')}<span><b>재생 속도</b><small>음 높이는 그대로 두고 느리게</small></span></span><div class="pc-ctrl"><input class="range" type="range" min="50" max="120" value="100" disabled aria-label="재생 속도"><span class="num dim">100%</span></div>${soon(7)}</div>
      <div class="pc"><span class="pc-label">${icon('metronome')}<span><b>메트로놈</b><small>분석한 박자에 맞춰 클릭 소리</small></span></span><label class="switch disabled"><input type="checkbox" disabled><span class="track"></span><span class="sr-only">메트로놈</span></label>${soon(7)}</div>
      <div class="pc"><span class="pc-label">${icon('layers')}<span><b>원곡 · 편곡 비교</b><small>같은 구간을 번갈아 듣기</small></span></span><div class="seg"><button type="button" aria-pressed="true" disabled>원곡</button><button type="button" aria-pressed="false" disabled>편곡</button></div>${soon(7)}</div>
      <div class="pc"><span class="pc-label">${icon('mic')}<span><b>연주 녹음</b><small>내 연주를 녹음해 원곡과 비교</small></span></span><button class="btn btn-secondary btn-sm" type="button" disabled>${icon('mic')}녹음 시작</button>${soon(8)}</div>
    </div>
  </section>

  <div class="two-col">
    <section class="surface"><div class="surface-head"><h2>연습 기록</h2></div>
      ${empty({ ico: 'clock', title: '연습 기록이 없어요', text: '연습 기능이 준비되면 구간 · 속도 · 시간이 프로젝트별로 기록돼요.' })}</section>
    <section class="surface"><div class="surface-head"><h2>개선도 분석</h2></div>
      ${empty({ ico: 'analysis', title: '비교할 녹음이 없어요', text: '녹음 기능이 준비되면 음 정확도 · 박자 안정성 변화를 보여 줄 예정이에요.' })}</section>
  </div>`;

  const ab = $('[data-ab]', el);
  function sync() {
    if (!ab) return;
    const on = isProjectPlaying() && player.rangeOnly && player.loop && player.state === 'playing';
    ab.setAttribute('aria-pressed', String(on));
    ab.innerHTML = `${icon(on ? 'pause' : 'play')}<span>${on ? '구간 반복 멈추기' : '구간 반복 시작'}</span>`;
  }
  if (ab) ab.onclick = () => {
    if (ab.getAttribute('aria-pressed') === 'true') { player.pause(); return; }
    attachSource(); player.setLoop(true); player.setRangeOnly(true); player.seek(s.a); player.play();
  };
  el.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
    const it = p.coaching.practice.plan.items[+b.dataset.step], err = setSelection({ a: it.range.a, b: it.range.b });
    if (err) return;
    attachSource(); player.setRangeOnly(true); player.setLoop(true); player.seek(it.range.a); player.play();
  });
  let last = '';
  const off = player.on(pl => { const k = pl.state + pl.rangeOnly + pl.loop + isProjectPlaying(); if (k !== last) { last = k; sync(); } });
  sync();
  return off;
}

/* AI Coach(STEP 06)가 만든 오늘의 연습 계획 — 속도는 '권장값'일 뿐 재생 속도는 아직 바뀌지 않음 */
function planCard(p) {
  const c = p && p.coaching && !Array.isArray(p.coaching) ? p.coaching.practice : null;
  if (!c || !c.plan) return `<section class="surface block"><div class="surface-head"><h2>AI Coach 연습 계획</h2></div><div class="surface-body"><p class="small muted">아직 받은 연습 계획이 없어요. <a href="#/coach">AI Coach</a>에서 시간을 고르고 "연습 시작하기"를 누르면 이곳에 계획이 나타나요.</p></div></section>`;
  const pl = c.plan;
  return `<section class="surface block" data-plan><div class="surface-head"><h2>AI Coach 연습 계획</h2>${badge('midi', pl.minutes + '분 · 규칙 기반')}<span class="grow"></span><a class="btn btn-ghost btn-sm" href="#/coach">${icon('coach')}코칭으로 돌아가기</a></div>
    <div class="surface-body"><ol class="co-plan">${pl.items.map((x, i) => `<li><span class="co-pm"><b class="num">${x.minutes}</b>분</span><div><b>${esc(x.title)}</b>${x.version === 'arr' ? ' <span class="chip" data-tone="accent">편곡본</span>' : ''}<p class="small muted">${esc(x.purpose)}</p>
      <p class="small num">${esc(x.range.label)} · 권장 속도 ${x.speed}% · ${x.reps}회 반복</p>
      <button class="btn btn-secondary btn-sm" type="button" data-step="${i}">${icon('repeat')}이 구간 반복 (원곡 속도)</button></div></li>`).join('')}</ol>
    <p class="note-line">${icon('info')}<span>합계 ${pl.total}분. 권장 속도는 직접 천천히 치거나 메트로놈 앱으로 맞춰 주세요. 재생 속도 조절은 아직 앱에 없어서(준비 중) 반복 재생은 원곡 속도예요.</span></p></div></section>`;
}
