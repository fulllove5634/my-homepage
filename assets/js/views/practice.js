/* =========================================================
   Practice — 개인 맞춤형 연습 모드 (STEP 07)
   - 같은 프로젝트 · 같은 하단 플레이어를 사용: 구간 반복, 재생 속도(50~120%), 메트로놈, 반복 횟수 기록
   - 원본 / 편곡본(STEP 05 실제 편곡) 전환, 어려운 구간 추천(STEP 04·06), AI Coach 연습 계획(STEP 06) 단계 진행
   - 연습 기록은 project.practice 에 저장. '연습 진행'은 연습 시간과 완료 체크일 뿐 연주 실력 · 정확도를 측정한 값이 아님
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, empty, toast, fmtPrecise } from '../ui.js';
import { session, bus } from '../store.js';
import { player } from '../player/player.js';
import { createMidiSource } from '../player/midi-source.js';
import { flowBar, sharedSelection } from '../ui/flow.js';
import { attachSource, setSelection, setPractice } from '../data/project.js';
import { createTimeline } from '../ui/timeline.js';
import { arrange } from '../arrange/engine.js';
import { coach } from '../coach/engine.js';
import { currentProfile, bandTag } from './difficulty.js';
import { mountRecording } from './recording.js';

export const RATES = [50, 60, 70, 80, 90, 100, 110, 120];
const cur = () => session.project;
/* 화면 밖(다른 페이지)에서도 유지되는 연습 상태 */
const S = { pid: null, ver: 'orig', reps: 5, run: null, step: null, srcs: new Map(), loopBase: 0, repsDone: false, mode: 'section', metroInit: false };

export const getPractice = p => { const v = p && p.practice; return v && !Array.isArray(v) ? v : { version: 1, sessions: [], done: {}, planKey: null, recordings: [] }; };
const save = patch => { const p = cur(); if (p) setPractice({ ...getPractice(p), ...patch }, { silent: true }); };
const fmtDur = s => { s = Math.round(s); const m = Math.floor(s / 60); return m ? `${m}분 ${String(s % 60).padStart(2, '0')}초` : `${s}초`; };
const dayKey = t => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const planOf = p => { const c = p && p.coaching && !Array.isArray(p.coaching) ? p.coaching : null; return c && ((c.practice && c.practice.plan) || c.plan) ? { plan: (c.practice && c.practice.plan) || c.plan, key: String(c.practice ? c.practice.sentAt : c.plan.minutes) + ':' + ((c.practice && c.practice.plan) || c.plan).total, sent: !!c.practice } : null; };
const versions = p => (p && p.kind === 'midi' ? p.arrangements || [] : []);

/* 편곡본 재생 원본: STEP 05의 옵션으로 실제 편곡을 다시 만든 MIDI (시간축 · 마디 길이는 원본과 같음) */
function arrSource(p, v) {
  const k = p.id + ':' + v.id; if (S.srcs.has(k)) return S.srcs.get(k);
  const r = arrange(session.media.midi, p.analysis, v.options); if (!r.ok) return null;
  const src = createMidiSource({ id: 'prac:' + k, name: `${v.name} · ${p.name}`, midi: r.midi, muted: new Set() });
  S.srcs.set(k, src); return src;
}
function useVersion(p, id, keep = true) {
  const t = player.time(), was = player.state === 'playing', ab = p.selection, ro = player.rangeOnly, lp = player.loop;
  let src = session.media.source;
  if (id !== 'orig') { const v = versions(p).find(x => x.id === id); src = v && p.analysis ? arrSource(p, v) : null; if (!src) { toast('편곡본을 불러오지 못했어요. 원본으로 재생해요.'); id = 'orig'; src = session.media.source; } }
  S.ver = id;
  if (player.source !== src) { player.load(src); player.setRange(ab); if (ro && ab) player.setRangeOnly(true); player.setLoop(lp); player.seek(keep ? t : 0); if (was) player.play(); }
  return id;
}
function ensureSource(p) { if (S.ver === 'orig') { attachSource(); } else if (!player.source || player.source === session.media.source) useVersion(p, S.ver); }

/* ---- 연습 시간 측정 (시작 · 일시정지 · 종료, 실제 경과 시간) ---- */
const runSec = () => { const r = S.run; return r ? r.acc + (r.at ? (Date.now() - r.at) / 1000 : 0) : 0; };

export function render(el) {
  let dispose = () => {}, pid = undefined;
  const off = bus.on('session', () => { const c = cur(); if ((c ? c.id : null) !== pid) { dispose(); go(); } });
  function go() { const c = cur(); pid = c ? c.id : null; dispose = mount(el); }
  go();
  return () => { off(); dispose(); };
}
function mount(el) {
  const p = cur(), offs = [];
  let tl = null, last = '', drawKey = '';
  const recHost = document.createElement('div'); recHost.className = 'rc-host';
  if (!p) { el.innerHTML = head() + empty({ ico: 'practice', title: '연습할 음악이 없어요', text: 'Studio에서 음악을 불러오거나 예제를 열어 주세요.', extra: `<a class="btn btn-primary" href="#/studio" style="margin-top:8px">${icon('upload')}음악 불러오기</a>` }); return () => {}; }
  if (S.pid !== p.id) { S.pid = p.id; S.ver = 'orig'; S.run = null; S.step = null; S.repsDone = false; const pl = planOf(p); if (pl && pl.sent && pl.plan.items[0]) S.reps = Math.max(1, pl.plan.items[0].reps || 5); }
  const a = p.analysis, sum = a && a.summary, bpm = sum && sum.bpm && sum.bpm.value ? Math.round(sum.bpm.value) : null;
  if (!S.metroInit) { S.metroInit = true; player.metro.bpm = bpm || 100; const mv = sum && sum.meter && sum.meter.value; const nb = mv ? parseInt(String(mv), 10) : 4; player.metro.beats = nb > 0 && nb <= 12 ? nb : 4; }
  if (S.ver !== 'orig' && !versions(p).find(v => v.id === S.ver)) S.ver = 'orig';

  function head() { return `<div class="view-head"><div><div class="eyebrow">Practice</div><h1>연습 모드</h1><p>어려운 구간만 골라 천천히, 정해진 횟수만큼 반복하고 연습 시간을 기록해요.</p></div></div>`; }

  const barsOf = () => (a ? a.bars.filter(b => !b.pickup) : []);
  const unitKo = a && a.kind === 'audio' ? '구간' : '마디';
  const barIdx = t => { const bs = barsOf(); let i = bs.findIndex(b => t < b.end - 1e-6); return i < 0 ? bs.length - 1 : i; };
  const rangeLabel = () => { const s = p.selection, bs = barsOf(); if (!s) return '곡 전체'; if (!bs.length) return `${fmtPrecise(s.a)}–${fmtPrecise(s.b)}`; const f = barIdx(s.a + 1e-3), t = barIdx(s.b - 1e-3); return f === t ? `${bs[f].i}${unitKo}` : `${bs[f].i}~${bs[t].i}${unitKo}`; };

  function draw() {
    const prof = a ? currentProfile() : null;
    let R = null; try { R = a ? coach(a, prof, 20, null) : null; } catch { R = null; }
    const tops = R && R.available ? R.tops : [];
    const vs = versions(p), pl = planOf(p), bs = barsOf(), s = p.selection;
    const fIdx = s && bs.length ? barIdx(s.a + 1e-3) : 0, tIdx = s && bs.length ? barIdx(s.b - 1e-3) : Math.max(0, bs.length - 1);
    const mt = player.metro;
    el.innerHTML = `${head()}
    <div data-flow>${flowBar('practice')}</div>
    <section class="surface block pr-now"><div class="surface-body">
      <div class="pr-title"><div><span class="dim small">현재 연습곡</span><h2>${esc(p.name)}</h2></div><span class="grow"></span>${p.kind === 'midi' ? badge('midi', 'MIDI 합성음') : badge('live', '실제 음원')}</div>
      <div class="co-facts"><div><span>BPM</span><b class="num">${bpm || '—'}</b></div><div><span>조성</span><b>${sum && sum.key && sum.key.text ? esc(sum.key.text) : '—'}</b></div><div><span>코드 진행</span><b>${sum && sum.progression && sum.progression.value ? esc(sum.progression.value) : '—'}</b></div>
        <div><span>내 체감 난이도</span>${R && R.available ? bandTag(R.d.personal, true) : '<b>분석 필요</b>'}</div></div>
      ${a ? '' : `<p class="note-line">${icon('info')}<span>분석 전이라 어려운 구간 추천 · 마디 선택은 할 수 없어요. <a href="#/analysis">Analysis</a>에서 분석하면 이어서 쓸 수 있고, 지금은 파형에서 직접 구간을 골라 연습할 수 있어요.</span></p>`}
      <div class="pr-ver" role="group" aria-label="연습할 버전"><span class="dim small">재생 버전</span>
        <div class="seg"><button type="button" data-ver="orig" aria-pressed="${S.ver === 'orig'}">원본</button>${vs.map(v => `<button type="button" data-ver="${v.id}" aria-pressed="${S.ver === v.id}" title="${esc(v.rangeLabel || '')}">${esc(v.name)} (${esc(v.rangeLabel || '편곡')})</button>`).join('')}</div>
        ${p.kind === 'midi' ? (vs.length ? '<span class="dim small">편곡본은 실제 MIDI 편곡이에요 · 같은 위치에서 바로 전환돼요</span>' : '<span class="dim small">편곡본이 없어요 · <a href="#/arrange">Arrange</a>에서 만들면 여기서 연습할 수 있어요</span>') : '<span class="dim small">MP3 · WAV는 편곡본을 만들 수 없어 원본만 연습해요</span>'}</div>
    </div></section>

    <section class="surface block"><div class="surface-head"><h2>연습 구간 · 재생</h2><span class="grow"></span><span class="chip" data-tone="accent" data-rl>${esc(rangeLabel())}</span></div><div class="surface-body">
      <div class="pr-tl" data-tl></div>
      <div class="pr-row">
        <button class="btn btn-primary" type="button" data-play>${icon('play')}<span>재생</span></button>
        <button class="btn btn-secondary" type="button" data-back>${icon('back')}구간 처음으로</button>
        <button class="btn btn-secondary" type="button" data-whole>전체 곡 재생</button>
        <span class="num pr-time" data-time>0:00 / 0:00</span>
        <input class="range pr-seek" type="range" min="0" max="1" step="0.01" value="0" data-seek aria-label="재생 위치">
      </div>
      <div class="pr-grid">
        <div class="pr-box"><h3 class="df-h">구간 선택 (${unitKo} 단위)</h3>
          <div class="pr-row"><label class="small dim">시작</label><select class="input" data-from ${bs.length ? '' : 'disabled'}>${bs.map((b, i) => `<option value="${i}" ${i === fIdx ? 'selected' : ''}>${b.i}${unitKo} (${fmtPrecise(b.start, 0)})</option>`).join('')}</select>
          <label class="small dim">끝</label><select class="input" data-to ${bs.length ? '' : 'disabled'}>${bs.map((b, i) => `<option value="${i}" ${i === tIdx ? 'selected' : ''}>${b.i}${unitKo}</option>`).join('')}</select></div>
          <p class="dim small">${bs.length ? '파형 · 피아노롤을 끌어서 선택해도 돼요.' : '파형 · 피아노롤을 끌어서 구간을 선택해 주세요.'}</p>
          <div class="pr-row"><button class="btn ${'btn-primary'}" type="button" data-ab>${icon('repeat')}<span>구간 반복 시작</span></button>
            <label class="small dim" for="prReps">목표 반복</label><input class="input pr-num" id="prReps" type="number" min="1" max="99" value="${S.reps}" data-reps><span class="small">회</span></div>
          <div class="pr-loop"><b class="num" data-loops>0</b><span> / ${S.reps}회 완료</span> <button class="btn btn-ghost btn-sm" type="button" data-resetloop>반복 횟수 초기화</button></div></div>
        <div class="pr-box"><h3 class="df-h">재생 속도</h3>
          <div class="pr-rates" role="group" aria-label="재생 속도">${RATES.map(r => `<button type="button" class="ex-chip" data-rate="${r}" aria-pressed="${Math.round(player.rate * 100) === r}">${r}%</button>`).join('')}</div>
          <p class="dim small" data-ratenote>${p.kind === 'midi' ? 'MIDI는 음 길이만 바뀌어요 · 음높이는 그대로예요.' : 'MP3 · WAV는 음정을 유지하는 시간 늘이기로 처리해요 (속도를 처음 바꿀 때 잠깐 계산해요). 100%에서 멀수록 소리가 조금 울릴 수 있어요.'}${bpm ? ` 현재 속도 기준 약 <b class="num" data-effbpm>${Math.round(bpm * player.rate)}</b> BPM.` : ''}</p></div>
        <div class="pr-box"><h3 class="df-h">메트로놈</h3>
          <div class="pr-row"><button class="btn ${mt.on ? 'btn-primary' : 'btn-secondary'}" type="button" data-metro aria-pressed="${mt.on}">${icon('metronome')}<span>${mt.on ? '메트로놈 끄기' : '메트로놈 켜기'}</span></button>
            <span class="pr-beats" data-beats aria-hidden="true">${Array.from({ length: mt.beats }, (_, i) => `<i class="${i === 0 ? 'acc' : ''}"></i>`).join('')}</span></div>
          <div class="pr-row"><label class="small dim" for="prBpm">BPM</label><input class="input pr-num" id="prBpm" type="number" min="30" max="240" value="${mt.bpm}" data-bpm><button class="btn btn-ghost btn-sm" type="button" data-bpm-d="-5">−5</button><button class="btn btn-ghost btn-sm" type="button" data-bpm-d="5">+5</button>${bpm ? '<button class="btn btn-ghost btn-sm" type="button" data-bpm-reset>곡 BPM</button>' : ''}
            <label class="small dim" for="prBeats">박자</label><select class="input" id="prBeats" data-nbeats>${[2, 3, 4, 5, 6, 7, 9, 12].map(n => `<option ${n === mt.beats ? 'selected' : ''} value="${n}">${n}박</option>`).join('')}</select></div>
          <div class="pr-row"><label class="small dim" for="prMv">음량</label><input class="range" id="prMv" type="range" min="0" max="1" step="0.05" value="${mt.vol}" data-mvol></div>
          <p class="dim small">첫 박은 높은 소리예요. 재생 중에는 곡 위치에 맞춰, 멈춰 있으면 단독으로 울려요.</p></div>
      </div>
    </div></section>

    <section class="surface block"><div class="surface-head"><h2>연습 모드</h2><span class="grow"></span>
      <div class="seg" role="group" aria-label="연습 모드">${[['whole', '전체 곡'], ['section', '어려운 구간'], ['arr', '편곡본'], ['coach', 'AI Coach 계획']].map(([id, k]) => `<button type="button" data-mode="${id}" aria-pressed="${S.mode === id}">${k}</button>`).join('')}</div></div>
      <div class="surface-body" data-modebody>${modeBody(tops, vs, pl)}</div></section>

    <div class="two-col">
      <section class="surface" id="prSession"><div class="surface-head"><h2>연습 시간 기록</h2></div><div class="surface-body">${sessionBody()}</div></section>
      <section class="surface"><div class="surface-head"><h2>최근 연습 기록</h2></div><div class="surface-body" data-recent>${recentBody()}</div></section>
    </div>
    <section class="surface block" id="prRec"><div class="surface-head"><h2>연주 녹음 · 내 연주 기록</h2>${badge('live', '실제 마이크 녹음')}<span class="grow"></span><span class="dim small">자기평가는 내가 매기는 점수예요 · AI 평가 아님</span></div><div class="surface-body" data-rec></div></section>
    <p class="dim small pr-foot">${icon('info')} 연습 시간 · 반복 횟수 · 계획 진행률은 얼마나 연습했는지를 기록한 값이에요. 연주 정확도나 실력 향상률이 아니에요.</p>`;
    $('[data-rec]', el).appendChild(recHost);
    bind(); mkTl(); sync(true);
  }

  function modeBody(tops, vs, pl) {
    const m = S.mode;
    if (m === 'whole') return `<p class="small">곡 전체를 처음부터 이어서 연습해요. 위쪽 재생 버튼 · 속도 · 메트로놈을 그대로 쓸 수 있어요.</p><div class="df-actions"><button class="btn btn-primary" type="button" data-whole>${icon('play')}${S.ver === 'orig' ? '원본' : '편곡본'} 전체 재생</button>${vs.length ? `<span class="dim small">위 '재생 버전'에서 원본 · 편곡본을 바꿀 수 있어요.</span>` : ''}</div>`;
    if (m === 'section') return !tops.length ? `<p class="small muted">${a ? '추천할 어려운 구간을 계산하지 못했어요.' : '분석 후에 어려운 구간을 자동으로 추천해요.'} 위에서 시작 · 끝 ${unitKo}를 직접 골라 연습해도 돼요.</p>` :
      `<p class="small muted">내 프로필 기준 체감 난이도 순서예요 (Analysis · AI Coach와 같은 계산).</p><div class="pr-list">${tops.map(t => `<div class="pr-item"><span class="co-rank">${t.rank}</span><div class="grow"><b>${esc(t.label)}</b> ${bandTag(t.personal)}<p class="small dim">${t.priorities.map(x => esc(x.ko)).join(' · ')} · 권장 ${t.speed}% · ${t.reps}회</p></div><button class="btn btn-secondary btn-sm" type="button" data-top="${t.rank - 1}">${icon('target')}이 구간 연습</button></div>`).join('')}</div>`;
    if (m === 'arr') return !vs.length ? `<p class="small muted">${p.kind === 'midi' ? '아직 편곡본이 없어요.' : 'MP3 · WAV는 편곡본을 만들 수 없어요.'} ${p.kind === 'midi' ? '<a href="#/arrange">Arrange</a>에서 어려운 구간을 편곡해 적용하면 여기서 원본과 번갈아 연습할 수 있어요.' : ''}</p>` :
      `<p class="small">같은 구간을 원본과 편곡본으로 번갈아 들으며 비교하고, 편곡본이 편해지면 원곡에 도전해요.</p>
      <ol class="co-ladder"><li>편곡본을 느린 속도(60~70%)로 반복해요.</li><li>편곡본을 100%로 올려요.</li><li>원본으로 바꿔 70% 속도부터 다시 시도해요.</li></ol>
      <div class="df-actions"><button class="btn btn-secondary btn-sm" type="button" data-cmp="orig">${icon('play')}원본으로 같은 구간 듣기</button>${vs.map(v => `<button class="btn btn-secondary btn-sm" type="button" data-cmp="${v.id}">${icon('play')}${esc(v.name)}로 같은 구간 듣기</button>`).join('')}<button class="btn btn-primary btn-sm" type="button" data-challenge>${icon('target')}원곡 도전 (원본 70%)</button></div>`;
    if (!pl) return `<p class="small muted">아직 연습 계획이 없어요. <a href="#/coach">AI Coach</a>에서 시간을 고르면 계획이 만들어지고, "연습 시작하기"로 이곳에 보내져요.</p>`;
    const done = getPractice(p).done || {}, n = pl.plan.items.length, dn = pl.plan.items.filter((_, i) => done[i]).length;
    return `<div class="pr-prog"><div class="df-meter" aria-hidden="true"><i style="width:${n ? dn / n * 100 : 0}%;background:var(--accent-2)"></i></div><b class="num">${dn} / ${n}단계 완료 (${n ? Math.round(dn / n * 100) : 0}%)</b><span class="dim small">계획 ${pl.plan.minutes}분 · 규칙 기반 · 연습 진행률일 뿐 실력 지표가 아니에요</span></div>
      <ol class="co-plan">${pl.plan.items.map((x, i) => `<li class="${done[i] ? 'pr-done' : ''} ${S.step === i ? 'pr-cur' : ''}"><span class="co-pm"><b class="num">${x.minutes}</b>분</span><div class="grow"><b>${esc(x.title)}</b>${x.version === 'arr' ? ' <span class="chip" data-tone="accent">편곡본</span>' : ''}<p class="small muted">${esc(x.purpose)}</p><p class="small num">${esc(x.range.label)} · 속도 ${x.speed}% · ${x.reps}회</p>
        <div class="df-actions"><button class="btn btn-secondary btn-sm" type="button" data-step="${i}">${icon('play')}${S.step === i ? '다시 적용' : '이 단계 시작 (구간·속도 자동 적용)'}</button><label class="pr-check"><input type="checkbox" data-done="${i}" ${done[i] ? 'checked' : ''}> 연습 완료</label></div></div></li>`).join('')}</ol>`;
  }
  function sessionBody() {
    const r = S.run, pr = getPractice(p), today = dayKey(Date.now()), tsum = pr.sessions.filter(x => dayKey(x.at) === today).reduce((s, x) => s + x.seconds, 0), all = pr.sessions.reduce((s, x) => s + x.seconds, 0);
    return `<div class="pr-timer"><b class="num" data-runsec>${fmtDur(runSec())}</b><span class="dim small">${r ? (r.at ? '연습 중' : '일시정지') : '연습을 시작하면 시간이 측정돼요'}</span></div>
      <div class="df-actions">${r ? `<button class="btn btn-secondary btn-sm" type="button" data-run="pause">${r.at ? '일시정지' : '이어서 연습'}</button><button class="btn btn-primary btn-sm" type="button" data-run="end">${icon('check')}연습 종료 · 기록</button>` : `<button class="btn btn-primary" type="button" data-run="start">${icon('practice')}연습 시작</button>`}</div>
      <dl class="kv"><dt>오늘 연습 시간</dt><dd class="num">${fmtDur(tsum)}</dd><dt>이 프로젝트 누적</dt><dd class="num">${fmtDur(all)} (${pr.sessions.length}회)</dd></dl>`;
  }
  function recentBody() {
    const ss = getPractice(p).sessions.slice(-6).reverse();
    return ss.length ? `<ul class="pr-recent">${ss.map(x => `<li><b>${new Date(x.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</b> · ${fmtDur(x.seconds)}<br><span class="small dim">${esc(x.label)} · 속도 ${x.speed}% · ${x.ver === 'orig' ? '원본' : '편곡본'} · 반복 ${x.loops}회${x.step != null ? ' · AI Coach 계획' : ''}</span></li>`).join('')}</ul><button class="btn btn-ghost btn-sm" type="button" data-clearlog>기록 지우기</button>` : `<p class="small muted">아직 연습 기록이 없어요. "연습 시작"으로 시간을 재고 "연습 종료"로 저장해요.</p>`;
  }

  /* ---- 동작 ---- */
  function applyRange(a0, b0) { const err = setSelection({ a: a0, b: b0 }); if (err) { toast(err); return false; } ensureSource(p); player.setRange(p.selection); return true; }
  function startLoop(from) {
    ensureSource(p); if (!p.selection) { toast('먼저 구간을 선택해 주세요.'); return; }
    player.setRange(p.selection); player.setRangeOnly(true); player.setLoop(true); player.loopCount = 0; S.repsDone = false; player.seek(p.selection.a); player.play(); sync();
  }
  function setRate(r) { player.setRate(r / 100); $$('[data-rate]', el).forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.rate === r))); sync(); }
  function runStart() { if (!S.run) { S.run = { start: Date.now(), at: Date.now(), acc: 0, loops0: player.loopCount }; } refreshSession(); }
  function runEnd() {
    const r = S.run; if (!r) return; const sec = runSec(); S.run = null;
    if (sec < 3) { toast('연습 시간이 너무 짧아 기록하지 않았어요 (3초 미만).'); refreshSession(); return; }
    const pr = getPractice(p), rec = { id: 'pr-' + Date.now().toString(36), at: r.start, seconds: Math.round(sec), label: rangeLabel(), speed: Math.round(player.rate * 100), ver: S.ver === 'orig' ? 'orig' : 'arr', verName: S.ver === 'orig' ? '원본' : (versions(p).find(v => v.id === S.ver) || {}).name, loops: Math.max(0, player.loopCount - r.loops0), step: S.step };
    save({ sessions: [...pr.sessions, rec].slice(-200 ) }); toast(`연습 ${fmtDur(sec)}을(를) 기록했어요.`); refreshSession(); $('[data-recent]', el).innerHTML = recentBody(); bindRecent();
  }
  function refreshSession() { const box = $('#prSession .surface-body', el); if (box) { box.innerHTML = sessionBody(); bindRun(); } }
  function bindRun() { $$('[data-run]', el).forEach(b => b.onclick = () => { const k = b.dataset.run; if (k === 'start') { runStart(); } else if (k === 'pause') { const r = S.run; if (r.at) { r.acc += (Date.now() - r.at) / 1000; r.at = 0; } else r.at = Date.now(); refreshSession(); } else runEnd(); }); }
  function bindRecent() { const c = $('[data-clearlog]', el); if (c) c.onclick = () => { save({ sessions: [], done: {} }); $('[data-recent]', el).innerHTML = recentBody(); refreshSession(); toast('연습 기록을 지웠어요.'); }; }
  function stepApply(i) {
    const pl = planOf(p); if (!pl) return; const it = pl.plan.items[i];
    S.step = i; S.reps = Math.max(1, it.reps || 5);
    if (it.version === 'arr' && versions(p).length) useVersion(p, (versions(p).find(v => v.id === p.arrActive) || versions(p).slice(-1)[0]).id); else if (it.version === 'orig' || it.version === 'arr') useVersion(p, 'orig');
    if (!applyRange(it.range.a, it.range.b)) return;
    setRate(RATES.reduce((b, r) => Math.abs(r - it.speed) < Math.abs(b - it.speed) ? r : b, 100)); startLoop(); toast(`${it.title}: ${it.range.label} · ${Math.round(player.rate * 100)}% · ${S.reps}회`); draw();
  }
  function bind() {
    $$('[data-ver]', el).forEach(b => b.onclick = () => { const was = player.state === 'playing'; useVersion(p, b.dataset.ver); $$('[data-ver]', el).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.ver === S.ver))); if (was && player.state !== 'playing') player.play(); sync(); });
    $('[data-play]', el).onclick = () => { ensureSource(p); player.toggle(); };
    $('[data-back]', el).onclick = () => { ensureSource(p); player.seek(player.bounds()[0]); };
    $$('[data-whole]', el).forEach(b => b.onclick = () => { ensureSource(p); player.setRangeOnly(false); player.setLoop(false); player.seek(0); player.play(); sync(); });
    const sk = $('[data-seek]', el); sk.onchange = () => { ensureSource(p); player.seek(+sk.value); }; sk.oninput = () => { $('[data-time]', el).textContent = fmtPrecise(+sk.value, 0) + ' / ' + fmtPrecise(player.duration(), 0); };
    const fr = $('[data-from]', el), to = $('[data-to]', el);
    const bsel = () => { const bs = barsOf(), f = Math.min(+fr.value, +to.value), t = Math.max(+fr.value, +to.value); applyRange(bs[f].start, bs[t].end); };
    if (fr) { fr.onchange = bsel; to.onchange = bsel; }
    $('[data-ab]', el).onclick = () => { if (player.loop && player.rangeOnly && player.state === 'playing') { player.pause(); } else startLoop(); };
    $('[data-reps]', el).onchange = e => { S.reps = Math.max(1, Math.min(99, +e.target.value || 1)); e.target.value = S.reps; S.repsDone = false; sync(); };
    $('[data-resetloop]', el).onclick = () => { player.loopCount = 0; S.repsDone = false; if (S.run) S.run.loops0 = 0; sync(); };
    $$('[data-rate]', el).forEach(b => b.onclick = () => { setRate(+b.dataset.rate); });
    $('[data-metro]', el).onclick = () => { player.setMetro({ on: !player.metro.on }); const m = player.metro, b = $('[data-metro]', el); b.className = 'btn ' + (m.on ? 'btn-primary' : 'btn-secondary'); b.setAttribute('aria-pressed', String(m.on)); b.querySelector('span').textContent = m.on ? '메트로놈 끄기' : '메트로놈 켜기'; };
    const bp = $('[data-bpm]', el), setBpm = v => { v = Math.max(30, Math.min(240, Math.round(+v) || 100)); bp.value = v; player.setMetro({ bpm: v }); };
    bp.onchange = () => setBpm(bp.value); $$('[data-bpm-d]', el).forEach(b => b.onclick = () => setBpm(+bp.value + +b.dataset.bpmD)); const br = $('[data-bpm-reset]', el); if (br) br.onclick = () => setBpm(bpm);
    $('[data-nbeats]', el).onchange = e => { player.setMetro({ beats: +e.target.value }); $('[data-beats]', el).innerHTML = Array.from({ length: player.metro.beats }, (_, i) => `<i class="${i === 0 ? 'acc' : ''}"></i>`).join(''); };
    $('[data-mvol]', el).oninput = e => player.setMetro({ vol: +e.target.value });
    $$('[data-mode]', el).forEach(b => b.onclick = () => { S.mode = b.dataset.mode; $$('[data-mode]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); bindMode(); });
    bindMode(); bindRun(); bindRecent();
  }
  function bindMode() {
    const R = (() => { try { return a ? coach(a, currentProfile(), 20, null) : null; } catch { return null; } })(), tops = R && R.available ? R.tops : [];
    const body = $('[data-modebody]', el); body.innerHTML = modeBody(tops, versions(p), planOf(p));
    $$('[data-whole]', body).forEach(b => b.onclick = () => { ensureSource(p); player.setRangeOnly(false); player.setLoop(false); player.seek(0); player.play(); sync(); });
    $$('[data-top]', body).forEach(b => b.onclick = () => { const t = tops[+b.dataset.top]; S.step = null; S.reps = t.reps; if (!applyRange(t.a, t.b)) return; setRate(RATES.reduce((x, r) => Math.abs(r - t.speed) < Math.abs(x - t.speed) ? r : x, 100)); startLoop(); toast(`${t.label} 연습: 권장 ${t.speed}% · ${t.reps}회`); draw(); });
    $$('[data-cmp]', body).forEach(b => b.onclick = () => { if (!p.selection) { toast('먼저 비교할 구간을 선택해 주세요.'); return; } useVersion(p, b.dataset.cmp, false); player.setRange(p.selection); player.setRangeOnly(true); player.seek(p.selection.a); player.play(); $$('[data-ver]', el).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.ver === S.ver))); sync(); });
    const ch = $('[data-challenge]', body); if (ch) ch.onclick = () => { useVersion(p, 'orig'); if (!p.selection) { toast('먼저 도전할 구간을 선택해 주세요.'); return; } setRate(70); startLoop(); draw(); };
    $$('[data-step]', body).forEach(b => b.onclick = () => stepApply(+b.dataset.step));
    $$('[data-done]', body).forEach(c => c.onchange = () => { const pr = getPractice(p), pl = planOf(p), done = { ...pr.done }; done[c.dataset.done] = c.checked; if (!c.checked) delete done[c.dataset.done]; save({ done, planKey: pl && pl.key }); bindMode(); });
  }
  function mkTl() {
    if (tl) { tl.destroy(); tl = null; }
    const host = $('[data-tl]', el), m = session.media; if (!host || !m) return;
    const midi = p.kind === 'midi' ? m.midi : null;
    tl = createTimeline(host, { kind: p.kind === 'audio' ? 'wave' : 'roll', duration: m.source.duration, waveform: m.waveform, midi, bars: midi && a ? a.bars.filter(b => !b.pickup).map(b => ({ bar: b.i, time: b.start })) : null, muted: m.source.muted || new Set(), follow: true,
      getSelection: () => p.selection, getTime: () => (player.source ? player.time() : p.position || 0),
      onSeek: t => { ensureSource(p); player.seek(t); }, onSelect: sel => { const err = setSelection(sel); if (err) toast(err); else { ensureSource(p); player.setRange(p.selection); } }, onNote: () => {}, onFollow: () => {} });
  }
  let lastKey = '';
  function sync(force) {
    if (!el.isConnected) return;
    const playing = player.state === 'playing', pb = $('[data-play]', el); if (!pb) return;
    const key = [playing, player.loop, player.rangeOnly, player.loopCount, S.reps, Math.round(player.rate * 100), player.metro.beat, player.metro.on].join();
    const t = player.source ? player.time() : 0;
    $('[data-time]', el).textContent = `${fmtPrecise(t, 0)} / ${fmtPrecise(player.duration() || (session.media ? session.media.source.duration : 0), 0)}`;
    const sk = $('[data-seek]', el); if (sk && document.activeElement !== sk) { sk.max = player.duration() || 1; sk.value = t; }
    if (tl) tl.tick(t, playing);
    if (S.run) { const rs = $('[data-runsec]', el); if (rs) rs.textContent = fmtDur(runSec()); }
    if (key === lastKey && !force) return; lastKey = key;
    pb.innerHTML = `${icon(playing ? 'pause' : 'play')}<span>${playing ? '일시정지' : '재생'}</span>`;
    const ab = $('[data-ab]', el), on = playing && player.loop && player.rangeOnly; ab.querySelector('span').textContent = on ? '구간 반복 멈추기' : '구간 반복 시작';
    $('[data-loops]', el).textContent = player.loopCount; $$('[data-rate]', el).forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.rate === Math.round(player.rate * 100))));
    const eb = $('[data-effbpm]', el); if (eb && bpm) eb.textContent = Math.round(bpm * player.rate);
    $$('.pr-beats i', el).forEach((i, k) => i.classList.toggle('on', player.metro.on && k === player.metro.beat));
    $('[data-rl]', el).textContent = rangeLabel();
    if (player.loop && player.rangeOnly && player.loopCount >= S.reps && !S.repsDone && playing) { S.repsDone = true; player.setLoop(false); toast(`목표 반복 ${S.reps}회를 마쳤어요. 이 구간을 한 번 더 확인하고 "연습 완료"를 체크해 보세요.`); }
  }
  /* 재생 위치 · 반복 · 메트로놈 표시는 플레이어 이벤트에 맞춰 갱신 (화면 갱신은 가벼운 값만) */
  offs.push(player.on(() => sync()));
  offs.push(bus.on('selection', () => { if (!el.isConnected) return; const s = p.selection, bs = barsOf(); if (bs.length) { const fr = $('[data-from]', el), to = $('[data-to]', el); if (fr && s) { fr.value = barIdx(s.a + 1e-3); to.value = barIdx(s.b - 1e-3); } } if (tl) tl.redraw(); sync(true); }));
  offs.push(bus.on('session', () => { if (!cur() || cur().id !== p.id) { /* 다른 프로젝트로 바뀌면 라우터가 다시 그림 */ } }));
  const rec = mountRecording(recHost, {
    project: () => cur(), versions: () => versions(p), changed: () => {},
    context: () => ({ label: rangeLabel(), speed: Math.round(player.rate * 100), ver: S.ver === 'orig' ? 'orig' : 'arr', verName: S.ver === 'orig' ? '원본' : (versions(p).find(v => v.id === S.ver) || {}).name, range: p.selection ? { a: p.selection.a, b: p.selection.b } : null, step: S.step }),
    startPlayback: () => { ensureSource(p); if (p.selection) startLoop(); else { player.setRangeOnly(false); player.seek(0); player.play(); } },
    stopPlayback: () => { if (player.state === 'playing') player.pause(); },
    playVersion: id => { useVersion(p, id, false); if (p.selection) { player.setRange(p.selection); player.setRangeOnly(true); player.seek(p.selection.a); } else player.seek(0); player.play(); $$('[data-ver]', el).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.ver === S.ver))); sync(); }
  });
  ensureSource(p);
  draw();
  const iv = setInterval(() => { if (S.run && $('[data-runsec]', el)) $('[data-runsec]', el).textContent = fmtDur(runSec()); }, 1000);
  return () => { offs.forEach(f => f()); clearInterval(iv); if (tl) tl.destroy(); rec.dispose(); };
}
