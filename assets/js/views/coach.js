/* =========================================================
   AI Coach — 개인 맞춤형 연주 코칭 (STEP 06)
   - 규칙 기반 코칭(coach/engine.js): 이 곡의 분석 · 난이도 · 편곡 결과와 내 프로필을 비교해 답합니다. 생성형 AI · 외부 API가 아니에요.
   - 실제 연주를 녹음 · 평가하지 않으므로 '실력 측정'이 아닌 '예상 부담'만 말합니다.
   - 결과 · 연습 계획 · 질문 기록은 project.coaching 에 저장되고 프로젝트를 다시 열면 복원됩니다.
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, empty, toast, fmtPrecise } from '../ui.js';
import { session, bus } from '../store.js';
import { player } from '../player/player.js';
import { flowBar, sharedSelection } from '../ui/flow.js';
import { attachSource, setSelection, setCoaching, setDifficulty } from '../data/project.js';
import { analyzeMidi } from '../analysis/midi.js';
import { computeDifficulty, LEVELS, WEAK, EXPERIENCE, bandOf } from '../analysis/difficulty.js';
import { arrange } from '../arrange/engine.js';
import { coach, answer, QUESTIONS, MINUTES, COACH_VERSION } from '../coach/engine.js';
import { currentProfile, bandTag } from './difficulty.js';
import { listRecordings } from './recording.js';
import { nextPractice } from '../coach/selfeval.js';

const C = { recs: [], pid: null, minutes: 20, arr: null, arrBusy: false, input: '' };
const cur = () => session.project;
const STATUS = { hard: 'var(--err)', watch: 'var(--warn)', ok: 'var(--ok)' };

/* 편곡 결과 (STEP 05): 적용 중인 편곡, 없으면 가장 최근 버전을 옵션으로 다시 만들어 실제 재분석 */
async function loadArr(p, profile) {
  const st = p.arrangements || [], v = st.find(x => x.id === p.arrActive) || st[st.length - 1];
  if (!v || p.kind !== 'midi' || !p.analysis || !session.media || !session.media.midi) { C.arr = null; return; }
  const key = v.id + JSON.stringify(v.options) + JSON.stringify(profile) + p.analysis.createdAt;
  if (C.arr && C.arr.key === key) return;
  const arr = arrange(session.media.midi, p.analysis, v.options);
  if (!arr.ok) { C.arr = null; return; }
  const A1 = await analyzeMidi(arr.midi);
  C.arr = { key, version: v, D0: computeDifficulty(p.analysis, profile), D1: computeDifficulty(A1, profile) };
}
const coachKey = (p, R) => `${p.analysis ? p.analysis.createdAt : 0}|${JSON.stringify(R.profile)}|${C.arr ? C.arr.key.slice(0, 30) + (C.arr.version.id) : 'noarr'}`;
const slim = t => ({ rank: t.rank, from: t.from, to: t.to, label: t.label, a: t.a, b: t.b, music: t.music, personal: t.personal, speed: t.speed, reps: t.reps, priorities: t.priorities.map(x => x.k), arrange: { recommend: t.arrange.recommend, directions: t.arrange.directions } });

export function render(el) {
  let offs = [], alive = true, R = null;

  function persist() {
    const p = cur(); if (!p || !R || !R.available) return;
    const old = p.coaching && !Array.isArray(p.coaching) ? p.coaching : { history: [] }, key = coachKey(p, R);
    const next = { ...old, version: COACH_VERSION, key, minutes: C.minutes, profile: R.profile, tops: R.tops.map(slim), plan: R.plan, arrangement: R.arrCoach.has ? { id: R.arrCoach.version.id, name: R.arrCoach.version.name, range: R.arrCoach.range, personal: [R.arrCoach.s0.personal, R.arrCoach.s1.personal], verdict: R.arrCoach.verdict } : null, history: old.history || [] };
    const strip = o => JSON.stringify({ ...o, updatedAt: 0 });
    if (strip(old) !== strip(next)) setCoaching({ ...next, updatedAt: Date.now() }, { silent: true });
  }
  const hist = () => { const p = cur(); return p && p.coaching && !Array.isArray(p.coaching) ? p.coaching.history || [] : []; };

  async function refresh() {
    const p = cur(); if (!p || !p.analysis) { R = null; draw(); return; }
    const prof = currentProfile();
    if (p.kind === 'midi' && (p.arrangements || []).length && !C.arrBusy) { C.arrBusy = true; try { await loadArr(p, prof); } catch (e) { C.arr = null; } C.arrBusy = false; }
    else if (!(p.arrangements || []).length) C.arr = null;
    try { C.recs = await listRecordings(p.id); } catch { C.recs = []; }
    if (!alive) return;
    R = coach(p.analysis, prof, C.minutes, C.arr);
    persist(); draw();
  }

  function draw() {
    const p = cur();
    el.innerHTML = `
    <div class="view-head">
      <div><div class="eyebrow">AI Coach</div><h1>AI 연주 코칭</h1>
        <p>이 곡의 분석 · 난이도 · 편곡 결과와 내 프로필을 비교해서, 어디를 어떻게 연습하면 좋을지 알려 드려요.</p></div>
      <div class="actions"><span class="chip" data-tone="accent" title="외부 AI · 서버 연결 없이 이 브라우저 안의 분석 데이터로 계산해요">규칙 기반 코칭 · 생성형 AI 아님</span></div>
    </div>
    <div data-flow>${flowBar('coach')}</div>
    ${sharedSelection('코칭 받을 구간')}
    <div data-body></div>`;
    const body = $('[data-body]', el);
    if (!p) { body.innerHTML = empty({ ico: 'coach', title: '열린 음악이 없어요', text: '<a href="#/studio">Studio</a>에서 음악을 불러오고 <a href="#/analysis">Analysis</a>에서 분석하면 맞춤 코칭을 받을 수 있어요.' }); return; }
    if (!p.analysis) { body.innerHTML = empty({ ico: 'analysis', title: '먼저 음악 분석이 필요해요', text: '코칭은 분석한 BPM · 코드 · 마디별 난이도를 바탕으로 해요. 같은 정보를 다시 입력하지 않아도 돼요. <a href="#/analysis">Analysis</a>에서 분석을 시작해 주세요.' }); return; }
    if (!R) { body.innerHTML = '<div class="empty"><span class="spinner"></span><p>코칭 데이터를 계산하는 중…</p></div>'; return; }
    if (!R.available) { body.innerHTML = empty({ ico: 'info', title: '코칭할 수 없어요', text: esc(R.reason) }); return; }
    body.innerHTML = summaryHtml(p) + diagHtml(p) + topsHtml(p) + chatHtml() + planHtml(p) + selfHtml() + arrHtml(p);
    bind(p);
    bus.emit('panel');
  }

  /* ---- 1. 요약 ---- */
  function summaryHtml(p) {
    const a = p.analysis, s = a.summary, pr = R.profile, midi = a.kind === 'midi';
    const key = s.key && s.key.text ? s.key.text : null, meter = s.meter && s.meter.value, bpm = s.bpm && s.bpm.value;
    const weak = WEAK.filter(w => pr.weak[w.id]);
    return `<section class="surface block co-sum"><div class="surface-head"><h2>현재 음악 · 내 프로필</h2>${midi ? badge('midi', 'MIDI 음표 기반 분석') : badge('estimate', 'MP3 · WAV 추정 분석')}<span class="grow"></span><a class="btn btn-ghost btn-sm" href="#/analysis">${icon('analysis')}분석 결과 · 프로필 바꾸기</a></div>
      <div class="surface-body">
        <div class="co-facts">
          <div><span>음악</span><b>${esc(p.name)}</b></div>
          <div><span>빠르기</span><b class="num">${bpm ? Math.round(bpm) + ' BPM' : '—'}</b>${s.bpm && s.bpm.src ? badge(s.bpm.src === 'midi' ? 'midi' : s.bpm.src === 'measured' ? 'measured' : 'estimate') : ''}</div>
          <div><span>조성</span><b>${key ? esc(key) : '—'}</b></div>
          <div><span>박자</span><b>${meter ? esc(meter) : '—'}</b></div>
          <div><span>마디</span><b class="num">${a.bars.length}</b></div>
          ${R.d.unit === 'seg' ? '<div><span>구간</span><b>4초 단위</b></div>' : ''}
        </div>
        <div class="df-scores">
          <div class="df-card"><span class="df-k">음악 자체 난이도</span>${bandTag(R.d.music, true)}<span class="dim small">프로필과 무관한 곡의 특성</span></div>
          <div class="df-card accent"><span class="df-k">나의 체감 난이도</span>${bandTag(R.d.personal, true)}<span class="dim small">${esc(LEVELS.find(l => l.id === pr.level).ko)} · ${esc(EXPERIENCE.find(e => e.id === pr.experience).ko)}</span></div>
          <div class="df-card"><span class="df-k">어려워한다고 선택한 요소</span><span class="small">${weak.length ? weak.map(w => `<b>${esc(w.ko)}</b>`).join(' · ') : '선택 없음'}</span><span class="dim small">Analysis에서 바꾸면 코칭이 바로 다시 계산돼요</span></div>
        </div>
        <p class="dim small co-note">${icon('info')}<span>이 코칭은 곡 데이터와 내 프로필을 비교한 <b>예상 부담</b>이에요. 내 실제 연주를 녹음하거나 평가한 적이 없어서, 실제 연주 실력이 측정된 결과가 아니에요.${midi ? '' : ' MP3 · WAV는 실제 음표를 알 수 없어 일부 요소만 추정해요.'}</span></p>
      </div></section>`;
  }

  /* ---- 2. 진단 ---- */
  function diagHtml() {
    const midi = R.ctx.a.kind === 'midi';
    return `<section class="surface block"><div class="surface-head"><h2>개인 맞춤형 연주 진단</h2><span class="grow"></span><span class="dim small">${midi ? '실제 음표로 계산한 항목과 추정 항목을 구분해 표시해요' : 'MP3 · WAV에서 확인할 수 있는 항목만 진단해요'}</span></div>
      <div class="surface-body"><div class="co-diag">${R.diag.map(r => r.available ? `
        <div class="co-d ${r.status}"><div class="co-d-top"><b>${esc(r.ko)}</b><span class="co-st" style="--c:${STATUS[r.status]}">${r.statusKo}</span>${r.weak ? '<span class="chip" data-tone="accent">내가 어렵다고 선택</span>' : ''}${r.src ? badge(r.src === 'midi' ? 'midi' : r.src === 'measured' ? 'measured' : 'estimate', r.src === 'midi' ? 'MIDI 계산값' : r.src === 'measured' ? '파일 기록값' : '추정값') : ''}</div>
          ${r.personal != null ? `<div class="co-bars"><span class="df-meter" aria-hidden="true"><i style="width:${r.music * 10}%;background:${bandOf(r.music).color}"></i></span><span class="df-meter pers" aria-hidden="true"><i style="width:${r.personal * 10}%;background:${bandOf(r.personal).color}"></i></span><span class="num dim small">곡 ${r.music.toFixed(1)} · 나에게 ${r.personal.toFixed(1)} / 10</span></div>` : ''}
          ${r.ev ? `<p class="small muted">${r.ev.label ? `<b>${esc(r.ev.label)}</b> — ` : ''}${esc(r.ev.text)}${r.ev.bars > 1 ? ` (부담 큰 마디 ${r.ev.bars}개)` : ''}</p>` : ''}
          <p class="small dim">${esc(r.help || '')}</p></div>`
        : `<div class="co-d na"><div class="co-d-top"><b>${esc(r.ko)}</b>${badge('na')}</div><p class="small dim">${esc(r.reason)} — 확인할 수 없는 항목은 진단하지 않아요.</p></div>`).join('')}</div></div></section>`;
  }

  /* ---- 3. 우선 연습 구간 TOP ---- */
  function topsHtml() {
    const tops = R.tops;
    return `<section class="surface block"><div class="surface-head"><h2>우선 연습 구간 TOP ${tops.length}</h2><span class="grow"></span><span class="dim small">마디별 체감 난이도 순서 · 어렵지 않은 구간은 넣지 않아요</span></div>
      <div class="surface-body">${tops[0].personal < 3.5 ? `<p class="small muted" style="margin-bottom:10px">전체적으로 내 수준에서 큰 부담이 없는 곡이에요. 그래도 상대적으로 가장 신경 쓸 구간을 알려 드려요.</p>` : ''}
        <div class="co-tops">${tops.map(s => `
        <article class="co-top"><div class="co-top-h"><span class="co-rank">${s.rank}</span><div><b>${esc(s.label)} 집중 연습</b><span class="num dim small"> ${fmtPrecise(s.a)}–${fmtPrecise(s.b)}</span></div><span class="grow"></span>${bandTag(s.personal)}<span class="dim small">음악 ${s.music.toFixed(1)}</span></div>
          <p class="small"><b>어려운 이유:</b> ${s.why.map(w => `${esc(w.ko)} — ${esc(w.text)}`).join(' · ')}</p>
          <p class="small"><b>먼저 연습할 요소:</b> ${s.priorities.map(x => `${esc(x.ko)}${x.weak ? ' (내가 어렵다고 선택)' : ''}`).join(', ')}</p>
          <div class="co-rec"><div><span>추천 속도</span><b class="num">원곡의 ${s.speed}%</b>${s.bpm ? `<small>${esc(s.bpm)}</small>` : ''}</div><div><span>추천 반복</span><b class="num">${s.reps}회씩</b><small>각 속도 단계마다</small></div><div><span>맞춤형 편곡</span><b>${s.arrange.audioOnly ? '제안만 가능' : s.arrange.recommend ? '추천' : '필요 없음'}</b><small>${s.arrange.audioOnly ? 'MP3 · WAV는 편곡본 없음' : s.arrange.recommend ? esc(s.arrange.directions.slice(0, 2).map(id => ({ chord: '코드 간소화', lh: '왼손 간소화', rh: '오른손 간소화', rhythm: '리듬 간소화', leap: '도약 완화', poly: '동시 음 줄이기' })[id]).join(' · ')) : '연습으로 충분해요'}</small></div></div>
          <details class="co-steps"><summary>단계별 연습 방법</summary><ol>${s.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol></details>
          <div class="df-actions">${actBtn('listen', '듣기', s)}${actBtn('loop', '구간 반복', s)}${actBtn('arrange', s.arrange.audioOnly ? '편곡 제안 보기' : '맞춤형 편곡하기', s)}${actBtn('analysis', '분석 결과 보기', s)}</div></article>`).join('')}</div>
        <p class="dim small">추천 속도와 반복 횟수는 이 곡의 분석 데이터와 내 프로필로 계산한 MeloMR 권장값이에요. 검증된 절대 기준이 아니니 내 몸 상태에 맞게 조절하세요. Practice에서 재생 속도(50~120%)와 메트로놈으로 바로 연습할 수 있어요.</p></div></section>`;
  }
  const actBtn = (id, label, s) => `<button class="btn btn-secondary btn-sm" type="button" data-act="${id}" data-from="${s.from}" data-to="${s.to}">${icon(id === 'listen' ? 'play' : id === 'loop' ? 'repeat' : id === 'arrange' ? 'arrange' : 'analysis')}${label}</button>`;

  /* ---- 4. 대화형 코칭 ---- */
  function ansHtml(e, i) {
    const a = e.ans, stale = e.key !== coachKey(cur(), R);
    return `<div class="co-msg q"><span>${esc(e.q)}</span></div>
      <div class="co-msg a ${a.intent === 'unsupported' ? 'uns' : ''}"><div class="co-a-h"><b>${esc(a.title)}</b>${badge('soon', a.tag || '규칙 기반 답변').replace('badge-soon', 'badge-user')}${stale ? `<span class="chip" data-tone="warn">이전 설정 기준</span><button class="btn btn-ghost btn-sm" type="button" data-reask="${i}">현재 데이터로 다시 묻기</button>` : ''}</div>
        ${(a.paras || []).map(t => `<p>${esc(t)}</p>`).join('')}
        ${a.steps && a.steps.length ? `<ol>${a.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}
        ${a.items && a.items.length ? `<ul>${a.items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        ${a.actions && a.actions.length ? `<div class="df-actions">${a.actions.map(x => `<button class="btn btn-secondary btn-sm" type="button" data-act="${x.id}" data-from="${x.from ?? ''}" data-to="${x.to ?? ''}">${esc(x.label)}</button>`).join('')}</div>` : ''}</div>`;
  }
  function chatHtml() {
    const h = hist();
    return `<section class="surface block" id="coChat"><div class="surface-head"><h2>코칭 질문하기</h2><span class="grow"></span><span class="dim small">이 곡의 분석 데이터로 답해요 · 질문은 어디에도 전송되지 않아요</span></div>
      <div class="surface-body"><div class="co-chips" role="group" aria-label="추천 질문">${QUESTIONS.map((q, i) => `<button class="ex-chip" type="button" data-q="${i}">${esc(q)}</button>`).join('')}</div>
        <form class="co-form" data-ask><label class="sr-only" for="coQ">질문 직접 입력</label><input class="input" id="coQ" maxlength="120" autocomplete="off" placeholder="예) 10마디가 왜 어려워요? / 15분 연습 계획 만들어 줘" value="${esc(C.input)}"><button class="btn btn-primary" type="submit">${icon('send')}질문하기</button></form>
        <div class="co-log" data-log aria-live="polite">${h.length ? h.map(ansHtml).join('') : `<p class="dim small">위 질문 버튼을 누르거나 직접 입력해 보세요. 생성형 AI가 아니라 분석 데이터 기반 규칙으로 답하기 때문에, 지원하지 않는 질문에는 답을 만들어 내지 않고 가능한 질문을 안내해요.</p>`}</div></div></section>`;
  }

  /* ---- 5. 연습 계획 ---- */
  function planHtml() {
    const pl = R.plan, tone = ['var(--accent-2)', 'var(--ok)', '#38BDF8', 'var(--warn)', '#F472B6', '#FB923C', '#818CF8'];
    return `<section class="surface block" id="coPlan"><div class="surface-head"><h2>오늘의 연습 계획</h2><span class="grow"></span>
      <div class="seg" role="group" aria-label="하루 연습 시간">${MINUTES.map(m => `<button type="button" data-min="${m}" aria-pressed="${C.minutes === m}">${m}분</button>`).join('')}</div></div>
      <div class="surface-body"><div class="co-timeline" aria-hidden="true">${pl.items.map((x, i) => `<i style="flex:${x.minutes};background:${tone[i % tone.length]}"></i>`).join('')}</div>
        <p class="small"><b>합계 <span class="num">${pl.total}</span>분</b> <span class="dim">(선택한 ${pl.minutes}분과 같아요 · 필요한 단계만 골랐어요)</span></p>
        <ol class="co-plan">${pl.items.map((x, i) => `<li><span class="co-pm" style="--c:${tone[i % tone.length]}"><b class="num">${x.minutes}</b>분</span><div><b>${esc(x.title)}</b>${x.version === 'arr' ? ' <span class="chip" data-tone="accent">편곡본</span>' : ''}<p class="small muted">${esc(x.purpose)}</p>
          <p class="small num">${esc(x.range.label)} · ${fmtPrecise(x.range.a, 0)}–${fmtPrecise(x.range.b, 0)} · 속도 ${x.speed}%${x.bpm ? ` (${esc(x.bpm.split(' (')[0])})` : ''} · ${x.reps}회 반복</p>
          <div class="df-actions"><button class="btn btn-secondary btn-sm" type="button" data-pa="loop" data-i="${i}">${icon('repeat')}${x.version === 'arr' ? '원곡 구간 반복' : '구간 반복'}</button>${x.version === 'arr' ? `<button class="btn btn-secondary btn-sm" type="button" data-pa="arrange" data-i="${i}">${icon('arrange')}Arrange에서 편곡본 듣기</button>` : ''}</div></div></li>`).join('')}</ol>
        <p class="dim small">${esc(pl.note)}</p>
        <div class="df-actions"><button class="btn btn-primary" type="button" data-start>${icon('practice')}연습 시작하기 (Practice로 계획 보내기)</button></div></div></section>`;
  }

  /* ---- 내 자기평가 기반 다음 연습 (STEP 08) ---- */
  function selfHtml() {
    const n = nextPractice(C.recs, R.tops);
    if (!n.has) return `<section class="surface block"><div class="surface-head"><h2>내 자기평가 기반 다음 연습</h2></div><div class="surface-body"><p class="small muted">아직 자기평가가 없어요. <a href="#/practice">Practice</a>에서 연주를 녹음하고 "자기평가 저장"을 하면, 내가 입력한 점수와 분석 데이터를 합쳐 다음 연습 방향을 알려 드려요. (AI가 연주를 분석하지는 않아요.)</p></div></section>`;
    return `<section class="surface block"><div class="surface-head"><h2>내 자기평가 기반 다음 연습</h2>${badge('user', '내가 입력한 평가')}</div><div class="surface-body">${n.paras.map(t => `<p class="small">${esc(t)}</p>`).join('')}<ul class="ar-explain">${n.items.map(t => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul>
      <p class="small dim">평균: ${Object.entries(n.avg).map(([k, v]) => `${{ chord: '코드 전환', rhythm: '리듬', tempo: '속도', notes: '음표', overall: '만족도' }[k]} ${v.toFixed(1)}`).join(' · ')} (5점 만점, 직접 평가)</p>
      <div class="df-actions"><a class="btn btn-secondary btn-sm" href="#/practice">${icon('practice')}Practice에서 이어서 연습</a></div></div></section>`;
  }

  /* ---- 6. 편곡 결과 기반 코칭 ---- */
  function arrHtml(p) {
    const ac = R.arrCoach;
    if (p.kind !== 'midi') return `<section class="surface block"><div class="surface-head"><h2>편곡 결과 기반 코칭</h2>${badge('estimate', 'MP3 · WAV')}</div><div class="surface-body"><p class="small muted">MP3 · WAV는 실제 음표를 알 수 없어 편곡본을 만들 수 없어요. 그래서 편곡 전후 비교도 없어요. Arrange에서는 코드 간소화 제안만 볼 수 있어요.</p></div></section>`;
    if (!ac.has) return `<section class="surface block"><div class="surface-head"><h2>편곡 결과 기반 코칭</h2></div><div class="surface-body">${C.arrBusy ? '<div class="empty"><span class="spinner"></span><p>편곡 결과를 다시 분석하는 중…</p></div>' : `<p class="small muted">아직 만든 편곡이 없어요. 편곡 전후 비교와 '편곡본 → 원곡' 연습 순서는 Arrange에서 편곡을 만든 뒤 여기에 나타나요. 비교 결과를 임의로 만들지 않아요.</p><div class="df-actions"><a class="btn btn-secondary btn-sm" href="#/arrange">${icon('arrange')}Arrange에서 편곡하기</a></div>`}</div></section>`;
    const v = { easier: '쉬워졌어요', same: '거의 달라지지 않았어요', harder: '더 어려워졌어요' }[ac.verdict];
    return `<section class="surface block"><div class="surface-head"><h2>편곡 결과 기반 코칭</h2>${badge('midi', '실제 재분석 결과')}<span class="grow"></span><span class="dim small">${esc(ac.version.name)} · ${esc(ac.range.label)}</span></div>
      <div class="surface-body"><div class="df-scores"><div class="df-card"><span class="df-k">구간 체감 난이도</span><span class="ar-ba">${bandTag(ac.s0.personal)}<i>→</i>${bandTag(ac.s1.personal)}</span><b class="num">${ac.dP > 0 ? '+' : ac.dP < 0 ? '−' : '±'}${Math.abs(ac.dP).toFixed(1)} ${v}</b></div>
        <div class="df-card"><span class="df-k">구간 음악 자체 난이도</span><span class="ar-ba">${bandTag(ac.s0.music)}<i>→</i>${bandTag(ac.s1.music)}</span></div></div>
        ${ac.paras.map(t => `<p class="small">${esc(t)}</p>`).join('')}
        ${ac.explain.length ? `<h3 class="df-h">실제로 바뀐 것</h3><ul class="ar-explain">${ac.explain.map(e => `<li>${icon('check')}<span>${esc(e.text)}</span></li>`).join('')}</ul>` : ''}
        ${ac.easier.length ? `<p class="small"><b>쉬워진 요소:</b> ${ac.easier.map(x => `${esc(x.ko)} ${x.from.toFixed(1)}→${x.to.toFixed(1)}`).join(' · ')}</p>` : ''}
        ${ac.worse.length ? `<p class="small"><b>오히려 늘어난 요소:</b> ${ac.worse.map(x => `${esc(x.ko)} ${x.from.toFixed(1)}→${x.to.toFixed(1)}`).join(' · ')}</p>` : ''}
        <p class="small"><b>편곡 후에도 어려운 구간:</b> ${ac.still.length ? ac.still.map(x => `${esc(x.label)}(체감 ${x.personal.toFixed(1)}${x.inArranged ? ' · 편곡 구간 안' : ''})`).join(', ') : '체감 5점 이상인 구간이 없어요.'}</p>
        <h3 class="df-h">편곡본 → 원곡으로 돌아가는 연습 순서</h3><ol class="co-ladder">${ac.ladder.map(s => `<li><span class="chip" data-tone="${s.ver === 'arr' ? 'accent' : 'idle'}">${s.ver === 'arr' ? '편곡본' : '원곡'} ${s.speed}%</span> ${esc(s.text)}</li>`).join('')}</ol>
        <div class="df-actions"><button class="btn btn-secondary btn-sm" type="button" data-act="arrange" data-from="${ac.range.from}" data-to="${ac.range.to}">${icon('arrange')}Arrange에서 비교 보기</button><button class="btn btn-secondary btn-sm" type="button" data-act="loop" data-from="${ac.range.from}" data-to="${ac.range.to}">${icon('repeat')}원곡 구간 반복</button></div></div></section>`;
  }

  /* ---- 동작 ---- */
  const rng = (f, t) => { const bars = R.d.bars; return { a: bars[f].start, b: bars[t].end }; };
  function doAct(id, f, t) {
    const p = cur(); f = f === '' || f == null ? null : +f; t = t === '' || t == null ? f : +t;
    if (id === 'plan') { $('#coPlan', el).scrollIntoView({ behavior: 'smooth' }); return; }
    if (id === 'practice') return startPractice();
    if (f == null) { location.hash = id === 'analysis' ? '#/analysis' : '#/arrange'; return; }
    const r = rng(f, t), err = setSelection(r);
    if (err) { toast(err); return; }
    if (id === 'listen' || id === 'loop') {
      attachSource(); player.setRangeOnly(true); player.setLoop(id === 'loop'); player.seek(r.a); player.play();
      toast(`${R.tops.find(s => s.from === f) ? R.tops.find(s => s.from === f).label : '선택 구간'}을(를) ${id === 'loop' ? 'A-B 반복' : '재생'}해요. (Practice에서 속도를 바꿔 연습할 수 있어요)`);
      return;
    }
    const s = R.tops.find(x => x.from === f) || { label: '선택 구간', music: R.d.music, personal: R.d.personal, why: [], priorities: [] };
    setDifficulty({ ...(p.difficulty || {}), focus: { from: f, to: t, a: r.a, b: r.b, label: R.d.unit === 'seg' ? '선택 구간' : (f === t ? `${R.d.bars[f].i}마디` : `${R.d.bars[f].i}~${R.d.bars[t].i}마디`), music: s.music, personal: s.personal, reasons: (s.why || []).map(w => ({ k: w.k, ko: w.ko, text: w.text })), target: 'arrange', from_coach: true, profile: R.profile, source: R.d.source, at: Date.now() } }, { silent: true });
    location.hash = id === 'arrange' ? '#/arrange' : '#/analysis';
  }
  function startPractice() {
    const p = cur(), old = p.coaching && !Array.isArray(p.coaching) ? p.coaching : {};
    setCoaching({ ...old, practice: { plan: R.plan, minutes: C.minutes, key: coachKey(p, R), sentAt: Date.now() } }, { silent: true });
    const first = R.plan.items[0]; if (first) setSelection({ a: first.range.a, b: first.range.b });
    location.hash = '#/practice';
  }
  function ask(q, replaceIdx) {
    const p = cur(), text = String(q || '').trim(); if (!text) { toast('질문을 입력해 주세요.'); return; }
    const ans = answer(text, R.ctx), old = p.coaching && !Array.isArray(p.coaching) ? p.coaching : {}, h = [...(old.history || [])];
    const entry = { q: text, ans: { ...ans, plan: undefined }, at: Date.now(), key: coachKey(p, R) };
    if (replaceIdx != null) h[replaceIdx] = entry; else h.push(entry);
    setCoaching({ ...old, history: h.slice(-30), updatedAt: Date.now() }, { silent: true });
    C.input = ''; draw();
    const log = $('[data-log]', el); if (log && log.lastElementChild) log.lastElementChild.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function bind(p) {
    $$('[data-act]', el).forEach(b => b.onclick = () => doAct(b.dataset.act, b.dataset.from, b.dataset.to));
    $$('[data-q]', el).forEach(b => b.onclick = () => ask(QUESTIONS[+b.dataset.q]));
    $$('[data-reask]', el).forEach(b => b.onclick = () => ask(hist()[+b.dataset.reask].q, +b.dataset.reask));
    $('[data-ask]', el).onsubmit = e => { e.preventDefault(); ask($('#coQ', el).value); };
    $('#coQ', el).oninput = e => { C.input = e.target.value; };
    $$('[data-min]', el).forEach(b => b.onclick = () => { C.minutes = +b.dataset.min; R = coach(p.analysis, currentProfile(), C.minutes, C.arr); persist(); draw(); });
    $('[data-start]', el).onclick = startPractice;
    $$('[data-pa]', el).forEach(b => b.onclick = () => { const it = R.plan.items[+b.dataset.i]; if (b.dataset.pa === 'arrange') { setSelection({ a: it.range.a, b: it.range.b }); location.hash = '#/arrange'; } else doAct('loop', it.range.from, it.range.to); });
  }

  offs.push(bus.on('session', () => { C.pid = null; C.arr = null; refresh(); }));
  offs.push(bus.on('selection', () => { if (R) draw(); }));
  offs.push(bus.on('project', () => { const p = cur(); if (!p || !p.analysis || !R) return; const prof = currentProfile(); const sig = JSON.stringify([(p.arrangements || []).map(a => a.id), p.arrActive, prof]); if (sig !== C.sig) { C.sig = sig; refresh(); } }));
  { const p = cur(); if (p) { C.sig = JSON.stringify([(p.arrangements || []).map(a => a.id), p.arrActive, currentProfile()]); if (C.pid !== p.id) { C.pid = p.id; const sv = p.coaching && !Array.isArray(p.coaching) ? p.coaching : null; if (sv && MINUTES.includes(sv.minutes)) C.minutes = sv.minutes; } } }
  draw(); refresh();
  return () => { alive = false; offs.forEach(f => f()); };
}

/* ---------- 오른쪽 패널 ---------- */
export function panel(el) {
  const p = cur(), sv = p && p.coaching && !Array.isArray(p.coaching) ? p.coaching : null;
  el.innerHTML = `
  <section class="psec"><h3>코칭 엔진</h3><dl class="kv"><dt>방식</dt><dd>규칙 기반 (생성형 AI 아님)</dd><dt>데이터</dt><dd>이 브라우저 안의 분석 결과</dd><dt>전송</dt><dd>없음 · 외부 API 미사용</dd><dt>버전</dt><dd>${COACH_VERSION}</dd></dl></section>
  <section class="psec"><h3>코칭에 쓰는 데이터</h3><ul class="ar-rules"><li>BPM · 조성 · 박자 · 코드 (Analysis)</li><li>마디별 난이도 · 가장 어려운 구간 (STEP 04)</li><li>내 연주 수준 · 경험 · 어려운 요소</li><li>편곡 전후 재분석 결과 (Arrange)</li><li>현재 선택한 구간</li></ul></section>
  <section class="psec"><h3>질문 기록</h3>${sv && (sv.history || []).length ? `<p class="small">${sv.history.length}개 저장됨 <span class="dim">(프로젝트 저장 시 함께 저장)</span></p><button class="btn btn-ghost btn-sm" type="button" data-clear>기록 지우기</button>` : '<p class="dim small">아직 질문 기록이 없어요.</p>'}
    <p class="dim small" style="margin-top:8px">연주 녹음은 Practice에서 할 수 있어요. AI가 연주를 분석하지는 않고, 코칭은 곡 데이터와 내가 입력한 자기평가 기반이에요.</p></section>`;
  const c = el.querySelector('[data-clear]');
  if (c) c.onclick = () => { setCoaching({ ...sv, history: [] }); toast('질문 기록을 지웠어요.'); };
}
