/* =========================================================
   Arrange — 맞춤형 부분 편곡 (STEP 05)
   흐름: ① 어려운 구간 고르기 → ② 내 수준에 맞춘 편곡 설정 → ③ BEFORE / AFTER 비교 · 재생 → ④ 적용 · 저장 · 다운로드
   - 편곡은 arrange/engine.js(MIDI 음표 기반)가 하고, 난이도는 STEP 04 공통 모듈(analysis/difficulty.js)로 편곡된 음표를 다시 분석해 계산합니다.
   - MP3 · WAV는 실제 오디오를 바꾸지 않고, 분석 데이터로 만든 '제안'만 보여 줍니다.
   - 원본 MIDI · 원본 분석은 바꾸지 않습니다. 편곡 버전은 옵션만 저장하고(project.arrangements) 같은 엔진으로 다시 만들어 복원합니다.
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, empty, toast, fmtPrecise, dialog } from '../ui.js';
import { session, bus } from '../store.js';
import { player } from '../player/player.js';
import { createMidiSource } from '../player/midi-source.js';
import { createTimeline } from '../ui/timeline.js';
import { flowBar, sharedSelection } from '../ui/flow.js';
import { attachSource, setSelection, setArrangements, setDifficulty } from '../data/project.js';
import { analyzeMidi } from '../analysis/midi.js';
import { computeDifficulty, explainBar, LEVELS, WEAK, BANDS, bandOf, COMPONENTS, COMP_KEYS } from '../analysis/difficulty.js';
import { arrange, writeMidi, recommend, rangeComps, suggestAudio, DIRECTIONS, STRENGTHS, ARR_VERSION } from '../arrange/engine.js';
import { currentProfile, bandTag, barName } from './difficulty.js';

const S = { pid: null, from: 0, to: 0, target: null, dirs: new Set(['auto']), strength: 2, res: null, busy: false, err: '', which: 'orig', rangeOnly: true, loop: false, restoring: false };
const cur = () => session.project;
const bandCell = v => { const b = bandOf(v); return b ? `<span class="df-cell num" style="background:${b.color};color:${b.ink}">${v.toFixed(1)}</span>` : '<span class="df-cell rest">–</span>'; };
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1);
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = v => Math.round(v * 10) / 10;

/* ---------- 난이도 (STEP 04 공통 모듈 그대로) ---------- */
let dCache = null;
function diff0() {
  const p = cur(), a = p && p.analysis; if (!a) return null;
  const prof = currentProfile(), key = `${p.id}|${a.createdAt}|${JSON.stringify(prof)}`;
  if (!dCache || dCache.key !== key) dCache = { key, d: computeDifficulty(a, prof) };
  return dCache.d;
}
function rangeStats(D, A, from, to) {
  const bs = D.bars.slice(from, to + 1).filter(b => !b.silent), ab = A.bars.slice(from, to + 1);
  const comps = {}; COMP_KEYS.forEach(k => { const v = bs.map(b => b.comps[k].v).filter(x => x != null); comps[k] = v.length ? r1(avg(v)) : null; });
  const dur = Math.max(0.01, A.bars[to].end - A.bars[from].start);
  return {
    music: bs.length ? r1(avg(bs.map(b => b.music))) : null, personal: bs.length ? r1(avg(bs.map(b => b.personal))) : null, comps,
    notes: ab.reduce((s, b) => s + (b.noteCount || 0), 0), perSec: r1(ab.reduce((s, b) => s + (b.noteCount || 0), 0) / dur),
    maxPoly: Math.max(0, ...ab.map(b => (b.polyphony ? b.polyphony.max : 0)))
  };
}

/* ---------- 편곡 만들기 (엔진 → 다시 분석 → 난이도 재계산) ---------- */
async function build(options) {
  const p = cur(), m = session.media; if (!p || !m || !m.midi) throw new Error('MIDI가 열려 있지 않아요.');
  const D0 = diff0(), prof = currentProfile();
  const o = { ...options, directions: [...options.directions] };
  if (o.directions.includes('auto')) o.autoPick = recommend(prof, o.target, rangeComps(D0, o.from, o.to)).map(r => r.id);
  const arr = arrange(m.midi, p.analysis, o);
  if (!arr.ok) return { key: JSON.stringify(o), options: o, arr, D0 };
  const A1 = await analyzeMidi(arr.midi);
  const D1 = computeDifficulty(A1, prof);
  return { key: JSON.stringify(o), options: o, arr, A1, D0, D1, bars: A1.bars.length === p.analysis.bars.length };
}
const optionsNow = () => ({ from: S.from, to: S.to, target: S.target, strength: S.strength, directions: [...S.dirs] });

function download(midi, name) {
  const blob = new Blob([writeMidi(midi)], { type: 'audio/midi' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]+/g, '_') + '.mid';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const arrState = p => ({ arrangements: p.arrangements || [], active: p.arrActive || null, hist: p.arrHistory || [] });

export function render(el) {
  let tlB = null, tlA = null, syncing = false, offs = [], alive = true;
  const p0 = cur();
  const profile = () => currentProfile();

  function initFor(p) {
    S.pid = p.id; S.res = null; S.err = ''; S.which = 'orig'; S.target = currentProfile().level; S.dirs = new Set(['auto']); S.strength = 2;
    const a = p.analysis, D = diff0(), f = p.difficulty && p.difficulty.focus;
    if (a && a.bars && a.bars.length) {
      const last = a.bars.length - 1;
      if (f && f.from != null && f.to <= last) { S.from = f.from; S.to = f.to; }
      else if (p.selection) { const r = barsForRange(a, p.selection.a, p.selection.b); S.from = r[0]; S.to = r[1]; }
      else if (D && D.available && D.hardest[0]) { S.from = D.hardest[0].from; S.to = D.hardest[0].to; }
      else { S.from = 0; S.to = Math.min(3, last); }
    }
    // 저장된 '적용 중' 편곡 복원 (옵션으로 다시 계산)
    const st = arrState(p), act = st.arrangements.find(x => x.id === st.active);
    if (act && p.kind === 'midi' && a && D && D.available) {
      S.restoring = true;
      loadVersion(act, false).finally(() => { S.restoring = false; if (alive) draw(); });
    }
  }
  const barsForRange = (a, t0, t1) => { const idx = a.bars.map((b, i) => [b, i]).filter(([b]) => b.end > t0 + 0.01 && b.start < t1 - 0.01).map(z => z[1]); return idx.length ? [idx[0], idx[idx.length - 1]] : [0, 0]; };
  async function loadVersion(v, redraw = true) {
    try {
      const r = await build(v.options); r.versionId = v.id;
      S.res = r; S.from = v.options.from; S.to = v.options.to; S.target = v.options.target; S.strength = v.options.strength; S.dirs = new Set(v.options.directions);
    } catch (e) { S.err = e.message; }
    if (redraw && alive) draw();
  }

  /* ---------- 화면 ---------- */
  function draw() {
    destroyTl();
    const p = cur();
    el.innerHTML = `
    <div class="view-head">
      <div><div class="eyebrow">Arrange</div><h1>맞춤형 편곡</h1>
        <p>원곡의 멜로디와 구조는 지키고, 어려운 구간의 <b>반주만</b> 내 수준에 맞게 바꿔요. 바뀐 만큼 난이도를 다시 계산해서 그대로 보여 드려요.</p></div>
    </div>
    <div data-flow>${flowBar('arrange')}</div>
    ${sharedSelection('편곡할 구간')}
    <div data-body></div>`;
    const body = $('[data-body]', el);
    if (!p) { body.innerHTML = empty({ ico: 'arrange', title: '열린 음악이 없어요', text: '<a href="#/studio">Studio</a>에서 MIDI를 열고 <a href="#/analysis">Analysis</a>에서 분석하면 어려운 구간을 편곡할 수 있어요.' }); return; }
    if (S.pid !== p.id) initFor(p);
    if (!p.analysis) { body.innerHTML = empty({ ico: 'analysis', title: '먼저 음악 분석이 필요해요', text: '편곡은 분석한 마디 · 코드 · 손 구분 데이터를 바탕으로 해요. <a href="#/analysis">Analysis</a>에서 분석 시작을 눌러 주세요.' }); return; }
    const D = diff0();
    if (!D || !D.available) { body.innerHTML = empty({ ico: 'info', title: '난이도를 계산할 수 없어요', text: esc(D ? D.reason : '분석 결과가 없어요.') }); return; }
    body.innerHTML = p.kind === 'midi' ? midiHtml(p, D) : audioHtml(p, D);
    bind(p, D);
  }

  const destroyTl = () => { if (tlB) tlB.destroy(); if (tlA) tlA.destroy(); tlB = tlA = null; };

  /* ① 구간 + ② 설정 (공통) */
  function rangeHtml(p, D) {
    const a = p.analysis, n = a.bars.length, st = rangeStats(D, a, S.from, S.to);
    const opts = i => `<option value="${i}">${barName(D.bars[i], D.unit)} · ${fmtPrecise(a.bars[i].start, 0)}</option>`;
    const worst = D.bars.slice(S.from, S.to + 1).reduce((m, b) => (b.personal ?? -1) > (m.personal ?? -1) ? b : m, D.bars[S.from]);
    const ex = worst.silent ? null : explainBar(D, worst.index);
    return `
    <section class="surface block ar-step"><div class="surface-head"><span class="ar-no">1</span><h2>어려운 구간 고르기</h2><span class="grow"></span><span class="dim small">그래프의 마디를 누르고, Shift+클릭으로 범위를 넓혀요</span></div>
      <div class="surface-body">
        <div class="ar-strip" role="group" aria-label="마디별 체감 난이도 — 편곡할 마디 선택"><div class="df-grid" style="--n:${n}">
          <span class="df-rl">체감</span>${D.bars.map((b, i) => `<button type="button" class="ar-cell${i >= S.from && i <= S.to ? ' on' : ''}" data-cell="${i}" aria-pressed="${i >= S.from && i <= S.to}" aria-label="${barName(b, D.unit)} 체감 ${b.personal == null ? '쉼' : b.personal.toFixed(1)}">${b.personal == null ? '–' : b.personal.toFixed(1)}${b.personal == null ? '' : `<i style="background:${bandOf(b.personal).color}"></i>`}</button>`).join('')}
          <span class="df-rl">마디</span>${D.bars.map(b => `<span class="df-no num">${b.pickup ? '못' : b.i}</span>`).join('')}</div></div>
        <div class="ar-range">
          <div class="field"><label for="arFrom">시작 마디</label><select class="select" id="arFrom">${D.bars.map((_, i) => opts(i)).join('')}</select></div>
          <div class="field"><label for="arTo">종료 마디</label><select class="select" id="arTo">${D.bars.map((_, i) => opts(i)).join('')}</select></div>
          <div class="ar-range-btns">
            <button class="btn btn-secondary btn-sm" type="button" data-hard ${D.hardest.length ? '' : 'disabled'}>${icon('target')}가장 어려운 구간 추천</button>
            <button class="btn btn-secondary btn-sm" type="button" data-ab ${p.selection ? '' : 'disabled title="Studio나 Analysis에서 A-B 구간을 먼저 선택하세요"'}>${icon('repeat')}A-B 구간 가져오기</button>
            <button class="btn btn-secondary btn-sm" type="button" data-prev>${icon('play')}선택 구간 미리 듣기</button>
          </div>
        </div>
        <div class="ar-now"><b>${rangeName(D)}</b> <span class="num dim">${fmtPrecise(a.bars[S.from].start)}–${fmtPrecise(a.bars[S.to].end)} · ${(a.bars[S.to].end - a.bars[S.from].start).toFixed(1)}초</span>
          <span class="ar-tags">음악 자체 ${st.music == null ? '—' : bandTag(st.music)} 체감 ${st.personal == null ? '—' : bandTag(st.personal)}</span></div>
        ${ex ? `<p class="small muted ar-why">어려운 이유: ${ex.reasons.slice(0, 2).map(r => `<b>${esc(r.ko)}</b> — ${esc(r.text)}`).join(' · ')}</p>` : '<p class="small dim">이 구간은 소리가 없어(쉼) 편곡할 내용이 없어요.</p>'}
      </div></section>`;
  }
  const rangeName = D => S.from === S.to ? barName(D.bars[S.from], D.unit) : `${D.bars[S.from].pickup ? '못갖춘' : D.bars[S.from].i}~${D.bars[S.to].i}마디`;

  function settingsHtml(p, D) {
    const prof = profile(), comps = rangeComps(D, S.from, S.to), rec = recommend(prof, S.target, comps), recIds = rec.map(r => r.id);
    return `
    <section class="surface block ar-step"><div class="surface-head"><span class="ar-no">2</span><h2>편곡 설정</h2><span class="grow"></span><span class="dim small">내 프로필(${LEVELS.find(l => l.id === prof.level).ko})을 불러왔어요 — 난이도 비교도 이 프로필로 해요</span></div>
      <div class="surface-body">
        <div class="ar-grid">
          <div class="field"><span class="label">목표 연주 수준</span>
            <div class="seg ar-seg" role="group" aria-label="목표 연주 수준">${LEVELS.map(l => `<button type="button" data-target="${l.id}" aria-pressed="${S.target === l.id}">${l.ko}</button>`).join('')}</div>
            <span class="dim small">이 수준이 한 번에 누르는 음 수 · 손 벌림의 기준이 돼요.</span></div>
          <div class="field"><span class="label">편곡 강도</span>
            <div class="seg ar-seg" role="group" aria-label="편곡 강도">${STRENGTHS.map(s => `<button type="button" data-strength="${s.id}" aria-pressed="${S.strength === s.id}">${s.ko}</button>`).join('')}</div>
            <span class="dim small">강할수록 더 많이 줄이고 더 크게 단순화해요.</span></div>
        </div>
        <div class="field"><span class="label">편곡 방향 <span class="dim small">(여러 개 선택 가능)</span></span>
          <div class="ar-dirs" role="group" aria-label="편곡 방향">${DIRECTIONS.map(d => `<button type="button" class="ar-dir${d.id === 'auto' ? ' auto' : ''}" data-dir="${d.id}" aria-pressed="${S.dirs.has(d.id)}"><b>${d.ko}</b>${recIds.includes(d.id) ? '<em>추천</em>' : ''}<small>${esc(d.help)}</small></button>`).join('')}</div></div>
        <div class="ar-rec">${rec.length ? `<b>이 구간 추천 방향</b><ul>${rec.map(r => `<li><b>${esc(DIRECTIONS.find(d => d.id === r.id).ko)}</b> — ${esc(r.reason)}</li>`).join('')}</ul>${S.dirs.has('auto') ? '<p class="dim small">자동 맞춤 편곡은 위 추천 방향을 모두 적용해요.</p>' : ''}`
          : `<b>추천 방향 없음</b><p class="dim small">이 구간은 목표 수준(${LEVELS.find(l => l.id === S.target).ko})에 비해 어려운 요소가 없어요. 직접 방향을 골라 더 단순하게 만들 수도 있어요.</p>`}</div>
        ${p.kind === 'midi' ? `<div class="ar-make"><button class="btn btn-primary btn-lg" type="button" data-make ${S.busy ? 'disabled' : ''}>${S.busy ? '<span class="spinner"></span>편곡하고 다시 분석하는 중…' : `${icon('arrange')}편곡 만들기`}</button>
          <span class="dim small">선택한 ${esc(rangeName(D))}만 바꾸고, 나머지 마디와 멜로디는 그대로 둬요.</span></div>` : ''}
        ${S.err ? `<p class="form-err" role="alert">${esc(S.err)}</p>` : ''}
      </div></section>`;
  }

  /* ---------- MIDI ---------- */
  function midiHtml(p, D) {
    const st = arrState(p), act = st.arrangements.find(x => x.id === st.active);
    return `
    ${act ? `<div class="locked-bar ar-active" role="status">${icon('check')}<span><b>현재 적용된 편곡: ${esc(act.name)}</b> (${esc(act.rangeLabel)}) — 원본 파일은 그대로이고, 편곡은 별도 버전으로 보관돼요.</span><span class="grow"></span><button class="btn btn-secondary btn-sm" type="button" data-restore>원본으로 복원</button></div>` : ''}
    ${rangeHtml(p, D)}${settingsHtml(p, D)}
    <div data-result>${S.res ? resultHtml(p, D) : S.restoring ? `<div class="empty"><span class="spinner"></span><p>저장된 편곡을 복원하는 중…</p></div>` : `<section class="surface block"><div class="surface-body"><p class="dim small">${icon('info')} <b>편곡 만들기</b>를 누르면 BEFORE / AFTER 비교, 난이도 변화, 실제 재생이 여기에 나타나요.</p></div></section>`}</div>
    ${versionsHtml(p)}`;
  }

  function resultHtml(p, D) {
    const R = S.res, arr = R.arr;
    if (!arr.ok) return `<section class="surface block ar-step"><div class="surface-head"><span class="ar-no">3</span><h2>편곡할 수 없어요</h2></div><div class="surface-body"><div class="df-unavail" role="status">${icon('alert')}<div><b>편곡하지 않았어요</b><p>${esc(arr.reason)}</p></div></div></div></section>`;
    const { D1 } = R, a0 = p.analysis, { from, to } = R.options;
    const s0 = rangeStats(R.D0, a0, from, to), s1 = rangeStats(D1, R.A1, from, to);
    const dM = r1((s1.music ?? 0) - (s0.music ?? 0)), dP = r1((s1.personal ?? 0) - (s0.personal ?? 0));
    const removed = arr.status.filter(s => s === 'removed').length, changed = arr.status.filter(s => s === 'changed').length;
    const verdict = v => v < -0.04 ? ['down', '쉬워졌어요'] : v > 0.04 ? ['up', '어려워졌어요'] : ['same', '변화 없음'];
    const card = (label, b, a, d) => { const [c, t] = verdict(d); return `<div class="df-card ar-delta ${c}"><span class="df-k">${label}</span><span class="ar-ba">${bandTag(b)}<i>→</i>${bandTag(a)}</span><b class="num">${sgn(d)} <span>${t}</span></b></div>`; };
    const rows = [
      ['음표 수', s0.notes, s1.notes, 0, '개'], ['초당 음표', s0.perSec, s1.perSec, 1, ''], ['동시에 누르는 음(최대)', s0.maxPoly, s1.maxPoly, 0, '음'],
      ...['speed', 'chord', 'change', 'poly', 'rhythm', 'range', 'hands'].filter(k => s0.comps[k] != null || s1.comps[k] != null).map(k => [COMPONENTS[k].ko + ' 점수', s0.comps[k], s1.comps[k], 1, '점', true])
    ];
    const bar = (i) => { const x = R.D0.bars[i], y = D1.bars[i]; const d = x.personal == null || y.personal == null ? null : r1(y.personal - x.personal); return { x, y, d }; };
    const idxs = []; for (let i = from; i <= to; i++) idxs.push(i);
    return `
    <section class="surface block ar-step" data-res><div class="surface-head"><span class="ar-no">3</span><h2>BEFORE / AFTER 비교</h2><span class="grow"></span>
      <span class="dim small">${esc(R.options.directions.includes('auto') ? '자동 맞춤' : R.options.directions.map(d => DIRECTIONS.find(x => x.id === d).ko).join(' · '))} · ${STRENGTHS.find(s => s.id === R.options.strength).ko} · 목표 ${LEVELS.find(l => l.id === R.options.target).ko}</span></div>
      <div class="surface-body">
        ${arr.empty ? `<div class="df-unavail" role="status">${icon('info')}<div><b>바뀐 음표가 없어요</b><p>${esc(arr.emptyReason)}</p></div></div>` : ''}
        <div class="df-scores">
          ${card('구간 · 음악 자체 난이도', s0.music, s1.music, dM)}${card('구간 · 나의 체감 난이도', s0.personal, s1.personal, dP)}
          <div class="df-card"><span class="df-k">바뀐 음표</span><b class="ar-big num">${removed + changed}<small>개</small></b><span class="dim small">삭제 ${removed} · 이동/조정 ${changed} · 유지 ${arr.midi.noteCount - changed}</span></div>
          <div class="df-card"><span class="df-k">곡 전체 점수 (참고)</span><span class="small">음악 <b class="num">${R.D0.music.toFixed(1)} → ${D1.music.toFixed(1)}</b></span><span class="small">체감 <b class="num">${R.D0.personal.toFixed(1)} → ${D1.personal.toFixed(1)}</b></span><span class="dim small">편곡한 구간이 곡의 일부라 변화가 작을 수 있어요</span></div>
        </div>
        <p class="dim small ar-fair">${icon('info')} 난이도는 편곡된 MIDI를 같은 분석 엔진 · 같은 프로필(${LEVELS.find(l => l.id === currentProfile().level).ko}) · 같은 가중치로 다시 계산한 값이에요. 줄이지 못한 항목이나 오히려 올라간 항목도 그대로 표시해요.</p>

        <h3 class="df-h">BEFORE / AFTER 피아노롤 <span class="dim small">트랙 색(보라 · 파랑) = 유지 · 노랑 = 바뀐 음 · 빨강 = 삭제된 음(BEFORE) · 흐린 음 = 편곡 범위 밖 (확대 · 이동은 두 화면이 함께 움직여요)</span></h3>
        <div class="ar-rolls">
          <div><div class="ar-rl"><b>BEFORE</b> 원곡 <span class="dim small">음표 ${p.analysis.input.noteCount}개</span></div><div class="tl-host roll ar-tl" data-tl-b></div></div>
          <div><div class="ar-rl"><b class="aft">AFTER</b> 편곡본 <span class="dim small">음표 ${arr.midi.noteCount}개</span></div><div class="tl-host roll ar-tl" data-tl-a></div></div>
        </div>

        <h3 class="df-h">들어 보고 비교하기 <span class="dim small">실제로 편곡된 음표를 재생해요 (합성음)</span></h3>
        <div class="ar-listen">
          <div class="seg" role="group" aria-label="듣는 버전"><button type="button" data-which="orig" aria-pressed="${S.which === 'orig'}">원본 듣기</button><button type="button" data-which="arr" aria-pressed="${S.which === 'arr'}">편곡본 듣기</button></div>
          <button class="btn btn-primary" type="button" data-play>${icon(player.state === 'playing' ? 'pause' : 'play')}<span>${player.state === 'playing' ? '일시정지' : '재생'}</span></button>
          <label class="switch"><input type="checkbox" data-range-only ${S.rangeOnly ? 'checked' : ''}><span class="track"></span>선택 구간만</label>
          <label class="switch"><input type="checkbox" data-loop ${S.loop ? 'checked' : ''}><span class="track"></span>구간 반복</label>
          <span class="dim small" data-which-note></span>
        </div>

        <h3 class="df-h">마디별 난이도 변화 <span class="dim small">체감 난이도 · 위 BEFORE / 아래 AFTER</span></h3>
        <div class="df-scroll"><div class="df-grid" style="--n:${idxs.length}">
          <span class="df-rl">BEFORE</span>${idxs.map(i => bandCell(bar(i).x.personal)).join('')}
          <span class="df-rl">AFTER</span>${idxs.map(i => bandCell(bar(i).y.personal)).join('')}
          <span class="df-rl">변화</span>${idxs.map(i => { const d = bar(i).d; return `<span class="df-cell num ar-d ${d == null ? '' : d < -0.04 ? 'down' : d > 0.04 ? 'up' : 'same'}">${d == null ? '–' : sgn(d)}</span>`; }).join('')}
          <span class="df-rl">마디</span>${idxs.map(i => `<span class="df-no num">${R.D0.bars[i].pickup ? '못' : R.D0.bars[i].i}</span>`).join('')}</div></div>

        <h3 class="df-h">항목별 변화 <span class="dim small">선택 구간 기준</span></h3>
        <div class="ar-table" role="table" aria-label="편곡 전후 항목별 변화">
          <div class="ar-tr head" role="row"><span role="columnheader">항목</span><span role="columnheader">BEFORE</span><span role="columnheader">AFTER</span><span role="columnheader">변화</span></div>
          ${rows.map(([n, x, y, dig, u, isScore]) => { const d = x == null || y == null ? null : r1(y - x); const c = d == null ? '' : d < -0.04 ? 'down' : d > 0.04 ? 'up' : 'same'; const f = v => v == null ? '—' : (dig ? v.toFixed(1) : v) + u;
            return `<div class="ar-tr" role="row"><span role="cell">${n}${isScore ? '' : ''}</span><span class="num" role="cell">${f(x)}</span><span class="num" role="cell">${f(y)}</span><span class="num ${c}" role="cell">${d == null ? '—' : sgn(d) + (c === 'up' ? ' ▲ 늘었어요' : c === 'down' ? ' ▼ 줄었어요' : ' 변화 없음')}</span></div>`; }).join('')}
        </div>

        <h3 class="df-h">무엇을 왜 바꿨나요?</h3>
        <ul class="ar-explain">${arr.explain.length ? arr.explain.map(e => `<li>${icon('check')}<span>${esc(e.text)}</span></li>`).join('') : '<li class="dim">실제로 바뀐 내용이 없어요.</li>'}</ul>
        <ul class="an-warn">${arr.limits.map(l => `<li>${icon('info')}<span>${esc(l)}</span></li>`).join('')}</ul>
        ${R.bars === false ? `<p class="form-err" role="alert">편곡 후 마디 수가 달라져 마디별 비교가 정확하지 않을 수 있어요.</p>` : ''}

        <div class="df-actions">
          <button class="btn btn-primary" type="button" data-apply ${arr.empty ? 'disabled title="바뀐 음표가 없어 적용할 것이 없어요"' : ''}>${icon('check')}편곡 적용 (버전으로 저장)</button>
          <button class="btn btn-secondary" type="button" data-dl>${icon('download')}편곡본 MIDI 다운로드</button>
          <button class="btn btn-secondary" type="button" data-undo ${arrState(p).hist.length ? '' : 'disabled title="되돌릴 적용 기록이 없어요"'}>${icon('back')}실행 취소</button>
          <button class="btn btn-ghost" type="button" data-restore ${arrState(p).active ? '' : 'disabled title="현재 적용된 편곡이 없어요"'}>원본으로 복원</button>
        </div>
        ${p.savedAt ? '' : `<p class="dim small">프로젝트를 Studio에서 저장하면 편곡 버전도 함께 저장되고, 다시 열었을 때 복원돼요.</p>`}
      </div></section>`;
  }

  function versionsHtml(p) {
    const st = arrState(p); if (!st.arrangements.length) return '';
    return `<section class="surface block"><div class="surface-head"><h2>편곡 버전</h2><span class="grow"></span><span class="dim small">원본 프로젝트는 그대로 두고 별도 버전으로 관리해요</span></div>
      <ul class="ar-vers">${st.arrangements.map(v => `<li class="${v.id === st.active ? 'on' : ''}"><div><b>${esc(v.name)}</b> ${v.id === st.active ? '<span class="chip" data-tone="accent">적용 중</span>' : ''}<small>${esc(v.rangeLabel)} · ${esc(v.optLabel)} · ${new Date(v.createdAt).toLocaleString('ko-KR')}</small>
        <small>체감 난이도(구간) ${v.stats.personal[0]} → ${v.stats.personal[1]} · 바뀐 음표 ${v.stats.changed}개</small></div>
        <span class="ar-vact"><button class="btn btn-secondary btn-sm" type="button" data-vload="${v.id}">비교해서 보기</button>
        ${v.id === st.active ? '' : `<button class="btn btn-secondary btn-sm" type="button" data-vapply="${v.id}">적용</button>`}
        <button class="btn btn-secondary btn-sm" type="button" data-vdl="${v.id}">${icon('download')}MIDI</button>
        <button class="icon-btn" type="button" data-vdel="${v.id}" aria-label="${esc(v.name)} 삭제" title="삭제">${icon('trash')}</button></span></li>`).join('')}</ul></section>`;
  }

  /* ---------- MP3 · WAV: 제안만 ---------- */
  function audioHtml(p, D) {
    const a = p.analysis, sug = suggestAudio(a, S.from, S.to), rec = recommend(profile(), S.target, rangeComps(D, S.from, S.to));
    return `
    <div class="locked-bar warn" role="note">${icon('alert')}<span><b>MP3 · WAV는 실제 오디오를 편곡할 수 없어요.</b> 실제 음표를 알 수 없어 음표 단위 편곡은 MIDI에서만 가능해요. 아래는 분석 데이터(추정)로 만든 <b>제안</b>이며, 오디오는 바뀌지 않아요.</span></div>
    ${rangeHtml(p, D)}
    <section class="surface block ar-step"><div class="surface-head"><h2>편곡 방향 제안</h2>${badge('estimate', '제안 · 오디오 변경 없음')}</div><div class="surface-body">
      <div class="field"><span class="label">목표 연주 수준</span><div class="seg ar-seg" role="group" aria-label="목표 연주 수준">${LEVELS.map(l => `<button type="button" data-target="${l.id}" aria-pressed="${S.target === l.id}">${l.ko}</button>`).join('')}</div></div>
      ${rec.length ? `<ul class="ar-explain">${rec.filter(r => ['chord', 'change', 'rhythm', 'rh', 'poly'].includes(r.id) || r.id === 'rh').map(r => `<li>${icon('info')}<span><b>${esc(DIRECTIONS.find(d => d.id === r.id).ko)}</b> — ${esc(r.reason)} (음원 기반 추정)</span></li>`).join('') || '<li class="dim">추천할 만한 방향이 없어요.</li>'}</ul>` : '<p class="dim small">이 구간은 목표 수준에 비해 어려운 요소가 없어요.</p>'}
      <h3 class="df-h">코드 간소화 제안 <span class="dim small">${esc(rangeName(D))} · 코드는 음원에서 추정한 값</span></h3>
      ${sug.length ? `<div class="ar-table" role="table" aria-label="코드 간소화 제안"><div class="ar-tr head c3" role="row"><span>마디</span><span>현재 코드(추정)</span><span>제안</span></div>${sug.map(s => `<div class="ar-tr c3" role="row"><span class="num">${s.bar}마디</span><span>${esc(s.from)}</span><span><b>${esc(s.to)}</b> <span class="dim small">${esc(s.how)} 연주해 보세요</span></span></div>`).join('')}</div>` : '<p class="dim small">이 구간에는 간소화할 만한 복잡한 코드가 없어요(추정 기준).</p>'}
      <ul class="an-warn"><li>${icon('info')}<span>손 구분 · 동시 발음 수 · 음역은 MP3 · WAV에서 알 수 없어 제안에 쓰지 않았어요.</span></li><li>${icon('info')}<span>실제 편곡본과 난이도 비교는 MIDI 파일에서만 제공해요.</span></li></ul>
    </div></section>`;
  }

  /* ---------- 이벤트 ---------- */
  function bind(p, D) {
    const redrawKeep = () => { draw(); bus.emit('panel'); };
    const setRange = (f, t) => {
      S.from = Math.min(f, t); S.to = Math.max(f, t); S.res = null;
      const a = p.analysis; setSelection({ a: a.bars[S.from].start, b: a.bars[S.to].end });
      setDifficulty({ ...(p.difficulty || {}), focus: null }, { silent: true });
      redrawKeep();
    };
    const f = $('#arFrom', el), t = $('#arTo', el);
    if (f) { f.value = S.from; t.value = S.to; f.onchange = () => setRange(+f.value, Math.max(+f.value, S.to)); t.onchange = () => setRange(Math.min(S.from, +t.value), +t.value); }
    $$('[data-cell]', el).forEach(b => b.onclick = e => { const i = +b.dataset.cell; e.shiftKey ? setRange(Math.min(S.from, i), Math.max(S.to, i)) : setRange(i, i); });
    const hard = $('[data-hard]', el); if (hard) hard.onclick = () => { const h = D.hardest[0]; setRange(h.from, h.to); toast(`가장 어려운 구간(${rangeName(D)})을 골랐어요.`); };
    const ab = $('[data-ab]', el); if (ab) ab.onclick = () => { const r = barsForRange(p.analysis, p.selection.a, p.selection.b); setRange(r[0], r[1]); toast('A-B 구간에 걸친 마디를 골랐어요.'); };
    const pv = $('[data-prev]', el); if (pv) pv.onclick = () => { S.which = 'orig'; listen('orig', true, true); };
    $$('[data-target]', el).forEach(b => b.onclick = () => { S.target = b.dataset.target; redrawKeep(); });
    $$('[data-strength]', el).forEach(b => b.onclick = () => { S.strength = +b.dataset.strength; redrawKeep(); });
    $$('[data-dir]', el).forEach(b => b.onclick = () => {
      const id = b.dataset.dir;
      if (id === 'auto') S.dirs = new Set(['auto']);
      else { S.dirs.delete('auto'); S.dirs.has(id) ? S.dirs.delete(id) : S.dirs.add(id); if (!S.dirs.size) S.dirs = new Set(['auto']); }
      redrawKeep();
    });
    const mk = $('[data-make]', el); if (mk) mk.onclick = async () => {
      S.busy = true; S.err = ''; redrawKeep();
      try { await new Promise(r => setTimeout(r, 30)); S.res = await build(optionsNow()); if (S.res.arr.ok) { S.which = 'orig'; } }
      catch (e) { S.err = '편곡 중 오류가 났어요: ' + e.message; S.res = null; }
      S.busy = false; if (alive) { redrawKeep(); const r = $('[data-res]', el); r && r.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    };
    const R = S.res;
    if (R && R.arr.ok) bindResult(p, D, R);
    $$('[data-restore]', el).forEach(b => b.onclick = () => { const st = arrState(p); if (!st.active) return; setArrangements({ arrActive: null, arrHistory: [...st.hist, st.active] }); toast('원본으로 복원했어요. 편곡 버전은 목록에 남아 있어요.'); redrawKeep(); });
    $$('[data-vload]', el).forEach(b => b.onclick = async () => { const v = arrState(p).arrangements.find(x => x.id === b.dataset.vload); S.busy = true; await loadVersion(v); S.busy = false; draw(); });
    $$('[data-vapply]', el).forEach(b => b.onclick = () => { const st = arrState(p); setArrangements({ arrActive: b.dataset.vapply, arrHistory: [...st.hist, st.active] }); toast('이 편곡 버전을 적용했어요.'); redrawKeep(); });
    $$('[data-vdl]', el).forEach(b => b.onclick = async () => { const v = arrState(p).arrangements.find(x => x.id === b.dataset.vdl); const r = await build(v.options); if (r.arr.ok) download(r.arr.midi, `${p.name} - ${v.name}`); });
    $$('[data-vdel]', el).forEach(b => b.onclick = async () => {
      const st = arrState(p), v = st.arrangements.find(x => x.id === b.dataset.vdel);
      const ok = await dialog({ title: '편곡 버전을 삭제할까요?', body: `'${esc(v.name)}'만 삭제돼요. 원본 음악과 다른 버전은 그대로예요.`, actions: [{ label: '삭제', value: true, kind: 'danger' }] }); if (!ok) return;
      setArrangements({ arrangements: st.arrangements.filter(x => x.id !== v.id), arrActive: st.active === v.id ? null : st.active, arrHistory: st.hist.map(h => h === v.id ? null : h) });
      if (S.res && S.res.versionId === v.id) S.res = null; toast('편곡 버전을 삭제했어요.'); redrawKeep();
    });
  }

  function bindResult(p, D, R) {
    const arr = R.arr, ab = { a: arr.range.a, b: arr.range.b };
    const idxOf = new Map(p.analysis ? session.media.midi.notes.map((n, i) => [n, i]) : []);
    const inRange = n => n.startTick >= arr.range.startTick && n.startTick < arr.range.endTick;
    const mkTl = (host, midi, style) => createTimeline(host, {
      kind: 'roll', tool: 'pan', duration: Math.max(0.5, session.media.midi.duration), midi, muted: new Set(), follow: true,
      bars: p.analysis.bars.filter(b => !b.pickup).map(b => ({ bar: b.i, time: b.start })),
      getSelection: () => ab, getTime: () => (isOurs() ? player.time() : ab.a), noteStyle: style,
      onSeek: t => seekAll(t), onSelect: () => {}, onNote: () => {}, onFollow: () => {},
      onView: () => { if (syncing) return; syncing = true; try { const v = (tlB && tlB.view()); if (v && tlA) { const w = tlA.view(); if (Math.abs(w.start - v.start) > 1e-6 || Math.abs(w.span - v.span) > 1e-6) tlA.setView(v.start, v.span); } } finally { syncing = false; } }
    });
    tlB = mkTl($('[data-tl-b]', el), session.media.midi, n => {
      const i = idxOf.get(n), st = arr.status[i];
      if (!inRange(n)) return { alpha: 0.22 };
      if (st === 'removed') return { color: '#F87171', alpha: 0.9, outline: '#FECACA' };
      if (st === 'changed') return { color: '#FBBF24', alpha: 1 };
      return null;
    });
    tlA = mkTl($('[data-tl-a]', el), arr.midi, n => !inRange(n) ? { alpha: 0.22 } : n.st === 'changed' ? { color: '#FBBF24', alpha: 1 } : null);
    // 두 롤을 같은 보기로 (선택 구간 중심)
    const pad = Math.max(0.5, (ab.b - ab.a) * 0.25);
    syncing = true; tlB.setView(Math.max(0, ab.a - pad), Math.min(session.media.midi.duration, ab.b - ab.a + pad * 2)); tlA.setView(tlB.view().start, tlB.view().span); syncing = false;
    // 이벤트 (따라가기 위해 아래 player 구독이 tick 호출)
    $$('[data-which]', el).forEach(b => b.onclick = () => { S.which = b.dataset.which; listen(S.which, player.state === 'playing', false); $$('[data-which]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); note(); });
    $('[data-play]', el).onclick = () => { if (!isOurs()) listen(S.which, true, false); else player.toggle(); };
    $('[data-range-only]', el).onchange = e => { S.rangeOnly = e.target.checked; if (isOurs()) { player.setRange(ab); player.setRangeOnly(S.rangeOnly); } };
    $('[data-loop]', el).onchange = e => { S.loop = e.target.checked; player.setLoop(S.loop); };
    $('[data-dl]', el).onclick = () => { download(arr.midi, `${p.name} - 편곡 ${R.options.from === R.options.to ? '' : ''}${rangeName(D)}`); toast('편곡본 MIDI를 내려받았어요.'); };
    $('[data-apply]', el).onclick = () => apply(p, D, R);
    const un = $('[data-undo]', el); un.onclick = () => { const st = arrState(p); if (!st.hist.length) return; const h = [...st.hist], prev = h.pop(); setArrangements({ arrActive: prev || null, arrHistory: h }); toast('마지막 적용을 취소했어요.'); draw(); bus.emit('panel'); };
    note();
  }
  function note() { const n = $('[data-which-note]', el); if (n) n.textContent = S.which === 'arr' ? '편곡본: 바뀐 음표가 그대로 재생돼요.' : '원본: 편곡 전 원곡이에요.'; }
  const isOurs = () => !!(player.source && (player.source === session.media.source || (S.res && S.res._src === player.source)));
  function arrSrc() { const R = S.res; if (!R._src) R._src = createMidiSource({ id: 'arr:' + cur().id + ':' + R.key, name: '편곡본 · ' + cur().name, midi: R.arr.midi }); return R._src; }
  function listen(which, play, orig) {
    const p = cur(), R = S.res, a = p.analysis;
    const rg = R && R.arr.ok ? { a: R.arr.range.a, b: R.arr.range.b } : { a: a.bars[S.from].start, b: a.bars[S.to].end };
    const src = which === 'arr' && R && R.arr.ok ? arrSrc() : session.media.source;
    const t = isOurs() ? player.time() : rg.a, was = player.state === 'playing';
    if (player.source !== src) player.load(src);
    player.setRange(rg); player.setRangeOnly(orig ? true : S.rangeOnly); player.setLoop(S.loop);
    const pos = (orig || S.rangeOnly) && (t < rg.a || t >= rg.b - 0.02) ? rg.a : t;
    player.seek(pos);
    if (play || was) player.play();
  }
  function seekAll(t) { if (!isOurs()) { const R = S.res; attachSource(); } player.seek(t); }

  function apply(p, D, R) {
    const st = arrState(p), arr = R.arr, o = R.options;
    const s0 = rangeStats(R.D0, p.analysis, o.from, o.to), s1 = rangeStats(R.D1, R.A1, o.from, o.to);
    const id = 'arr-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const v = {
      id, name: `편곡 ${st.arrangements.length + 1}`, createdAt: Date.now(), version: ARR_VERSION, options: o, profile: currentProfile(),
      rangeLabel: rangeName(D), optLabel: `${o.directions.includes('auto') ? '자동 맞춤' : o.directions.map(d => DIRECTIONS.find(x => x.id === d).ko).join('·')} · ${STRENGTHS.find(s => s.id === o.strength).ko} · 목표 ${LEVELS.find(l => l.id === o.target).ko}`,
      stats: { changed: arr.changedCount, removed: arr.status.filter(s => s === 'removed').length, music: [s0.music, s1.music], personal: [s0.personal, s1.personal], songMusic: [R.D0.music, R.D1.music], songPersonal: [R.D0.personal, R.D1.personal], comps: [s0.comps, s1.comps] },
      explain: arr.explain.map(e => ({ id: e.id, count: e.count, text: e.text })), applied: arr.applied
    };
    setArrangements({ arrangements: [...st.arrangements, v], arrActive: id, arrHistory: [...st.hist, st.active] });
    S.res.versionId = id;
    toast(`'${v.name}'을(를) 적용하고 버전으로 저장했어요. 원본은 그대로예요.`);
    draw(); bus.emit('panel');
  }

  offs.push(player.on(pl => {
    const ours = isOurs(), t = ours ? pl.time() : cur() ? cur().position : 0, pl_ = ours && pl.state === 'playing';
    if (tlB) tlB.tick(t, pl_); if (tlA) tlA.tick(t, pl_);
    const b = $('[data-play]', el); if (b) { b.innerHTML = `${icon(ours && pl.state === 'playing' ? 'pause' : 'play')}<span>${ours && pl.state === 'playing' ? '일시정지' : '재생'}</span>`; }
  }));
  offs.push(bus.on('session', () => { S.pid = null; S.res = null; draw(); }));
  offs.push(bus.on('analysis', () => { if (cur() && cur().analysis) { dCache = null; draw(); } }));
  offs.push(bus.on('settings', () => {}));
  draw();
  return () => {
    alive = false; offs.forEach(f => f()); destroyTl();
    // 편곡본 재생 중이었다면 원래 프로젝트 음원으로 되돌림
    if (S.res && S.res._src && player.source === S.res._src) { player.pause(); attachSource(); }
    if (player.loop && S.loop) player.setLoop(false);
  };
}

/* ---------- 오른쪽 패널 ---------- */
export function panel(el) {
  const p = cur(), R = S.res;
  if (!p) { el.innerHTML = `<section class="psec">${empty({ ico: 'arrange', title: '열린 음악 없음', text: 'Studio에서 MIDI를 열어 주세요.', compact: true })}</section>`; return; }
  const st = arrState(p);
  el.innerHTML = `
  <section class="psec"><h3>편곡 원칙</h3><ul class="ar-rules">
    <li>선택한 마디의 <b>반주</b>만 바꿔요</li><li>멜로디 · 조성 · 박자 · 전체 길이는 그대로</li><li>선택 밖 마디의 음표는 한 개도 바꾸지 않아요</li><li>원본 파일 · 원본 분석은 덮어쓰지 않아요</li><li>난이도는 편곡된 음표를 다시 분석해 계산해요</li></ul></section>
  ${R && R.arr.ok ? `<section class="psec"><h3>지금 만든 편곡</h3><dl class="kv"><dt>구간</dt><dd class="num">${fmtPrecise(R.arr.range.a)} – ${fmtPrecise(R.arr.range.b)}</dd><dt>바뀐 음표</dt><dd class="num">${R.arr.changedCount}개</dd><dt>멜로디 유지</dt><dd>${R.arr.melodyOk ? '예 (검사 통과)' : '아니오'}</dd><dt>범위 밖 유지</dt><dd>${R.arr.outsideOk ? '예 (검사 통과)' : '아니오'}</dd><dt>적용 방법</dt><dd>${esc((R.arr.applied || []).map(d => DIRECTIONS.find(x => x.id === d).ko).join(', ') || '—')}</dd></dl></section>` : ''}
  <section class="psec"><h3>편곡 버전</h3>${st.arrangements.length ? `<ul class="ar-rules">${st.arrangements.map(v => `<li>${esc(v.name)}${v.id === st.active ? ' · <b>적용 중</b>' : ''}<br><small class="dim">${esc(v.rangeLabel)}</small></li>`).join('')}</ul>` : '<p class="dim small">아직 없어요. 편곡을 만들고 적용하면 이곳에 쌓여요.</p>'}
    <p class="dim small" style="margin-top:8px">${p.kind === 'midi' ? 'AI Coach와 Practice에서 이 편곡 결과 · 변경 이유 · 난이도 변화를 이어서 활용해요.' : 'MP3 · WAV는 편곡본을 만들 수 없고 제안만 제공해요.'}</p></section>`;
}
