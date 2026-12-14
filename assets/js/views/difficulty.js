/* =========================================================
   Analysis — 개인 맞춤형 난이도 (STEP 04)
   - 계산은 analysis/difficulty.js(공통 모듈)가 담당. 이 파일은 화면 · 저장 · 재생 연동만 합니다.
   - 프로필을 바꾸면 이미 있는 분석 결과(project.analysis)로 난이도만 다시 계산합니다. 음악 파일은 다시 분석하지 않아요.
   - project.difficulty 에 {프로필 · 줄인 결과 · 다음 단계로 넘길 구간}을 저장합니다 (원본 분석 데이터는 그대로).
   ========================================================= */
import { $, $$, esc, badge, toast, fmtPrecise } from '../ui.js';
import { icon } from '../icons.js';
import { session, bus, load, save } from '../store.js';
import { player } from '../player/player.js';
import { attachSource, setSelection, setDifficulty } from '../data/project.js';
import {
  MODEL_VERSION, LEVELS, EXPERIENCE, WEAK, WEAK_LEVELS, BANDS, bandOf, COMPONENTS, COMP_KEYS, DEFAULT_PROFILE,
  normalizeProfile, computeDifficulty, explainBar, packResult, SIMPLE, TIPS, IMPROVE
} from '../analysis/difficulty.js';

const D = { pid: null, sel: null, cache: null };   // sel: {from, to} (결과 bars의 인덱스)
const cur = () => session.project;
const SRC = { midi: ['midi', 'MIDI 계산값'], estimate: ['estimate', '추정값'], na: ['na', '평가 불가'] };

export function currentProfile() {
  const p = cur();
  return normalizeProfile((p && p.difficulty && p.difficulty.profile) || load('difficultyProfile', null) || DEFAULT_PROFILE);
}
function compute() {
  const p = cur(), a = p && p.analysis; if (!a) return null;
  const prof = currentProfile(), key = `${a.createdAt}|${a.engine}|${JSON.stringify(prof)}|${MODEL_VERSION}`;
  if (D.cache && D.cache.key === key && D.cache.pid === p.id) return D.cache.res;
  const res = computeDifficulty(a, prof);
  D.cache = { key, pid: p.id, res };
  return res;
}
/* 저장 데이터 갱신 (바뀐 경우에만) */
function persist(res) {
  const p = cur(); if (!p || !res) return;
  const packed = packResult(res), old = p.difficulty;
  const key = `${p.analysis.createdAt}|${JSON.stringify(res.profile)}|${MODEL_VERSION}`;
  if (old && old.key === key) return;
  setDifficulty({ model: MODEL_VERSION, key, profile: res.profile, result: packed, focus: old ? old.focus || null : null, computedAt: Date.now() }, { silent: true });
}
export const bandTag = (v, big = false) => { const b = bandOf(v); return b ? `<span class="df-tag${big ? ' big' : ''}" style="--c:${b.color};--ink:${b.ink}"><b class="num">${v.toFixed(1)}</b><span>${b.ko}</span></span>` : '<span class="dim">—</span>'; };
export const barName = (b, unit) => unit === 'seg' ? `${b.i}번 구간` : b.pickup ? '못갖춘마디' : `${b.i}마디`;
const rangeName = (r, f, t) => { const A = r.bars[f], B = r.bars[t]; return f === t ? barName(A, r.unit) : r.unit === 'seg' ? `${A.i}~${B.i}번 구간` : `${A.pickup ? '못갖춘' : A.i}~${B.i}마디`; };

export function mountDifficulty(host) {
  let offs = [], guard = false;

  function draw() {
    const p = cur(), a = p && p.analysis;
    if (!p || !session.media || !a) { host.innerHTML = ''; return; }
    if (D.pid !== p.id) { D.pid = p.id; D.sel = null; }
    const prof = currentProfile(), res = compute();
    host.innerHTML = `
    <section class="surface block df" aria-labelledby="dfTitle">
      <div class="surface-head"><h2 id="dfTitle">개인 맞춤 난이도</h2>${badge('user', 'MeloMR 자체 산정 모델')}<span class="grow"></span><span class="dim small">피아노 기준 · 10점 척도</span></div>
      <div class="surface-body">
        <p class="muted small df-note">공인된 음악 평가 기준(등급 시험 · 급수)이 아니라, 분석 데이터로 계산하는 MeloMR 자체 모델이에요. 같은 곡도 내 연주 수준과 어려운 요소에 따라 <b>체감 난이도</b>가 달라져요. 프로필을 바꿔도 <b>음악 자체 난이도</b>는 그대로예요.</p>
        <div class="df-profile" role="group" aria-label="내 연주 프로필">
          <div class="field"><span class="label">연주 수준</span>
            <div class="seg df-levels" role="group" aria-label="연주 수준">${LEVELS.map(l => `<button type="button" data-level="${l.id}" aria-pressed="${prof.level === l.id}" title="${esc(l.help)}">${l.ko}</button>`).join('')}</div>
            <span class="dim small" data-level-help>${esc(LEVELS.find(l => l.id === prof.level).help)}</span></div>
          <div class="field"><label for="dfExp">연주 경험</label>
            <select class="select" id="dfExp">${EXPERIENCE.map(e => `<option value="${e.id}" ${prof.experience === e.id ? 'selected' : ''}>${e.ko}</option>`).join('')}</select></div>
          <div class="df-weaks">${WEAK.map(w => `<div class="field"><label for="dfW-${w.id}">${w.ko} <span class="dim small">${esc(w.help)}</span></label>
            <select class="select" id="dfW-${w.id}" data-weak="${w.id}">${WEAK_LEVELS.map(o => `<option value="${o.v}" ${prof.weak[w.id] === o.v ? 'selected' : ''}>${o.ko}</option>`).join('')}</select></div>`).join('')}</div>
        </div>
        <div data-df-result></div>
      </div>
    </section>`;
    bind();
    drawResult();
  }

  function bind() {
    const set = patch => {
      const next = normalizeProfile({ ...currentProfile(), ...patch, weak: { ...currentProfile().weak, ...(patch.weak || {}) } });
      save('difficultyProfile', next);
      const p = cur();
      if (p) setDifficulty({ ...(p.difficulty || {}), profile: next, key: null }, { silent: true });   // 아래 persist가 결과를 채움
      drawResult();
      $$('[data-level]', host).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.level === next.level)));
      const h = $('[data-level-help]', host); if (h) h.textContent = LEVELS.find(l => l.id === next.level).help;
      bus.emit('panel');
    };
    $$('[data-level]', host).forEach(b => b.onclick = () => set({ level: b.dataset.level }));
    $('#dfExp', host).onchange = e => set({ experience: e.target.value });
    $$('[data-weak]', host).forEach(s => s.onchange = () => set({ weak: { [s.dataset.weak]: +s.value } }));
  }

  function drawResult() {
    const box = $('[data-df-result]', host), p = cur(); if (!box || !p || !p.analysis) return;
    const r = compute();
    if (!r.available) { box.innerHTML = `<div class="df-unavail" role="status">${icon('info')}<div><b>난이도를 평가하지 않았어요</b><p>${esc(r.reason)}</p></div></div>`; persist(r); return; }
    persist(r);
    if (D.sel && (D.sel.to >= r.bars.length)) D.sel = null;
    const midi = r.kind === 'midi', hardest = r.hardest[0];
    box.innerHTML = `
      <div class="df-scores">
        <div class="df-card"><span class="df-k">음악 자체 난이도</span>${bandTag(r.music, true)}<span class="dim small">곡의 음악적 특성만 본 점수 · 프로필과 무관</span></div>
        <div class="df-card accent"><span class="df-k">나의 체감 난이도</span>${bandTag(r.personal, true)}<span class="dim small">${esc(LEVELS.find(l => l.id === r.profile.level).ko)} · ${esc(EXPERIENCE.find(e => e.id === r.profile.experience).ko)}${WEAK.filter(w => r.profile.weak[w.id]).length ? ' · 어려운 요소 ' + WEAK.filter(w => r.profile.weak[w.id]).map(w => w.ko).join(', ') : ''}</span></div>
        <div class="df-card"><span class="df-k">계산 방식</span><span>${midi ? badge('midi', 'MIDI 음표 기반 계산') : badge('estimate', '음원 기반 추정')}</span><span class="dim small">평가한 요소 ${Math.round(r.coverage * 100)}% · ${midi ? '실제 음표로 계산' : '소리 시작 · 코드 추정만 사용'}</span></div>
      </div>
      ${!midi ? `<div class="locked-bar warn" role="note">${icon('alert')}<span><b>MP3 · WAV는 추정이에요.</b> 실제 음표를 알 수 없어 일부 요소는 평가하지 않아요. 아래 '평가 불가' 항목에는 점수를 만들어 넣지 않았어요.</span></div>` : ''}
      <details class="df-how"><summary>점수는 어떻게 계산했나요?</summary>
        <div class="df-how-body">
          <p>마디마다 7개 요소(0~10점)를 분석 데이터에서 계산한 뒤 <b>가중 평균 70% + 가장 어려운 요소 30%</b>로 합쳐 마디 점수를 만들어요. 곡 점수는 <b>마디 평균 55% + 가장 어려운 상위 10% 마디 45%</b>예요. 체감 난이도는 요소마다 '내 수준'과 비교해 보정해요: <code>s + 0.8 × (s − 내 수준)</code>, 내 수준 = 연주 수준 점수 + 경험 보정 − 0.9 × 어려운 요소 정도.</p>
          <ul>${COMP_KEYS.map(k => `<li><b>${COMPONENTS[k].ko}</b> (가중치 ${Math.round(COMPONENTS[k].w * 100)}%) — ${esc(SIMPLE[k])}</li>`).join('')}</ul>
          <p class="dim small">${esc(r.model)} · 같은 분석 결과와 같은 프로필이면 항상 같은 점수가 나와요. 편곡(STEP 05) 전후 비교에도 이 모델과 프로필을 그대로 써요.</p>
        </div></details>
      <ul class="an-warn">${r.limits.map(l => `<li>${icon('info')}<span>${esc(l)}</span></li>`).join('')}</ul>

      <h3 class="df-h">구성 요소별 난이도</h3>
      <div class="df-comps">${COMP_KEYS.map(k => compRow(k, r)).join('')}</div>

      <h3 class="df-h">${r.unit === 'seg' ? '구간별' : '마디별'} 난이도 <span class="dim small">막대 = 나의 체감 · 가는 선 = 음악 자체 · 눌러서 선택, Shift+클릭으로 범위 선택</span></h3>
      <div class="df-legend">${BANDS.map(b => `<span><i style="background:${b.color}"></i>${b.ko} ${b.id === 'easy' ? '~3.4' : b.id === 'normal' ? '3.5~5.4' : b.id === 'hard' ? '5.5~7.4' : '7.5~'}</span>`).join('')}<span><i class="rest"></i>쉼(소리 없음)</span></div>
      <div class="df-scroll"><div class="df-grid" style="--n:${r.bars.length}" role="group" aria-label="${r.unit === 'seg' ? '구간' : '마디'}별 난이도 그래프와 히트맵">
        <span class="df-rl graph">체감<br>점수</span>${r.bars.map((b, i) => graphCol(b, i, r)).join('')}
        <span class="df-rl">음악</span>${r.bars.map(b => heatCell(b.music)).join('')}
        <span class="df-rl">체감</span>${r.bars.map(b => heatCell(b.personal)).join('')}
        <span class="df-rl">${r.unit === 'seg' ? '구간' : '마디'}</span>${r.bars.map(b => `<span class="df-no num">${b.pickup ? '못' : b.i}</span>`).join('')}
      </div></div>

      <h3 class="df-h">가장 어려운 구간 <span class="dim small">체감 난이도가 높은 순서 · 연속 ${Math.min(4, r.bars.length)}${r.unit === 'seg' ? '구간' : '마디'} 기준</span></h3>
      <div class="df-hard">${r.hardest.map((h, i) => hardCard(h, i, r)).join('') || '<p class="dim small">구분할 만한 구간이 없어요.</p>'}</div>
      <div data-df-detail></div>`;
    bindResult(r);
    drawDetail(r);
  }

  const compRow = (k, r) => {
    const c = r.comps[k], w = COMPONENTS[k];
    if (c.music == null) return `<div class="df-comp na"><span class="df-cn">${w.ko}</span><span class="df-na">${badge('na')} <span class="dim small">${esc(c.reason || '평가할 데이터가 없어요')}</span></span></div>`;
    const bm = bandOf(c.music), bp = bandOf(c.personal), s = SRC[c.src] || SRC.estimate;
    return `<div class="df-comp"><span class="df-cn">${w.ko} ${badge(s[0], s[1])}</span>
      <span class="df-pair"><span class="df-meter" aria-hidden="true"><i style="width:${c.music * 10}%;background:${bm.color}"></i></span><span class="df-val num">음악 ${c.music.toFixed(1)} · ${bm.ko}</span></span>
      <span class="df-pair"><span class="df-meter pers" aria-hidden="true"><i style="width:${c.personal * 10}%;background:${bp.color}"></i></span><span class="df-val num">체감 ${c.personal.toFixed(1)} · ${bp.ko}</span></span></div>`;
  };
  const graphCol = (b, i, r) => {
    const sel = D.sel && i >= D.sel.from && i <= D.sel.to, name = barName(b, r.unit);
    if (b.personal == null) return `<button type="button" class="df-col rest" data-i="${i}" aria-pressed="${!!sel}" aria-label="${name}: 소리 없음(쉼)"><span class="df-rest">쉼</span></button>`;
    const bp = bandOf(b.personal), bm = bandOf(b.music);
    return `<button type="button" class="df-col" data-i="${i}" aria-pressed="${!!sel}" title="${name} · ${fmtPrecise(b.start)} · 음악 ${b.music.toFixed(1)}(${bm.ko}) · 체감 ${b.personal.toFixed(1)}(${bp.ko})" aria-label="${name}: 체감 ${b.personal.toFixed(1)}점 ${bp.ko}, 음악 자체 ${b.music.toFixed(1)}점">
      <span class="df-fill" style="height:${Math.max(3, b.personal * 10)}%;background:${bp.color}"></span><span class="df-mk" style="bottom:${b.music * 10}%"></span></button>`;
  };
  const heatCell = v => { const b = bandOf(v); return b ? `<span class="df-cell num" style="background:${b.color};color:${b.ink}" title="${b.ko}">${v.toFixed(1)}</span>` : '<span class="df-cell rest" title="쉼">–</span>'; };
  const hardCard = (h, i, r) => {
    const ex = explainBar(r, r.bars.slice(h.from, h.to + 1).reduce((m, b) => (b.personal ?? -1) > (r.bars[m].personal ?? -1) ? b.index : m, h.from));
    const why = ex ? ex.reasons.slice(0, 2).map(x => esc(x.ko)).join(' · ') : '';
    return `<div class="df-hc"><div class="df-hc-top"><b>${i + 1}위 · ${rangeName(r, h.from, h.to)}</b><span class="num dim small">${fmtPrecise(h.start)}–${fmtPrecise(h.end)}</span></div>
      <div class="df-hc-sc">${bandTag(h.personal)}<span class="dim small">음악 ${h.music.toFixed(1)}</span></div><p class="small muted">주된 이유: ${why || '—'}</p>
      <button class="btn btn-secondary btn-sm" type="button" data-pick="${h.from}-${h.to}">${icon('target')}이 구간 자세히 보기</button></div>`;
  };

  function bindResult(r) {
    $$('.df-col', host).forEach(b => b.onclick = e => {
      const i = +b.dataset.i;
      D.sel = e.shiftKey && D.sel ? { from: Math.min(D.sel.from, i), to: Math.max(D.sel.to, i) } : { from: i, to: i };
      refreshSel(r);
    });
    $$('[data-pick]', host).forEach(b => b.onclick = () => { const [f, t] = b.dataset.pick.split('-').map(Number); D.sel = { from: f, to: t }; refreshSel(r); const d = $('[data-df-detail]', host); d && d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  }
  function refreshSel(r) {
    $$('.df-col', host).forEach(b => { const i = +b.dataset.i; b.setAttribute('aria-pressed', String(!!D.sel && i >= D.sel.from && i <= D.sel.to)); });
    drawDetail(r);
  }

  /* ---------- 선택 구간 상세 ---------- */
  function drawDetail(r) {
    const box = $('[data-df-detail]', host); if (!box) return;
    if (!D.sel) { box.innerHTML = `<div class="df-detail empty"><p class="dim small">${icon('target')} 그래프의 ${r.unit === 'seg' ? '구간' : '마디'}를 누르거나 위 '가장 어려운 구간'을 고르면 어려운 이유와 연습 방법이 여기에 나와요.</p></div>`; return; }
    const { from, to } = D.sel, bars = r.bars.slice(from, to + 1), act = bars.filter(b => b.personal != null);
    const A = bars[0], B = bars[bars.length - 1];
    if (!act.length) { box.innerHTML = `<div class="df-detail"><h3 class="df-h">${rangeName(r, from, to)}</h3><p class="muted small">이 구간은 소리가 없어(쉼) 난이도를 평가하지 않아요.</p></div>`; return; }
    const mean = f => Math.round(act.reduce((s, b) => s + f(b), 0) / act.length * 10) / 10;
    const music = mean(b => b.music), pers = mean(b => b.personal);
    const worst = act.reduce((m, b) => (b.personal > m.personal ? b : m), act[0]);
    const ex = explainBar(r, worst.index);
    const comps = COMP_KEYS.map(k => { const vs = act.filter(b => b.comps[k].v != null); return vs.length ? { k, music: Math.round(vs.reduce((s, b) => s + b.comps[k].v, 0) / vs.length * 10) / 10, personal: Math.round(vs.reduce((s, b) => s + b.personalComps[k], 0) / vs.length * 10) / 10 } : null; }).filter(Boolean).sort((x, y) => y.personal - x.personal);
    const tips = [...new Set(ex.reasons.map(x => x.k))];
    const chords = [...new Set(bars.flatMap(b => cur().analysis.bars[b.index] ? (cur().analysis.bars[b.index].chords || []).map(c => c.label) : []))].slice(0, 8);
    const rh = bars.map(b => cur().analysis.bars[b.index] && cur().analysis.bars[b.index].rhythm).filter(Boolean);
    const midi = r.kind === 'midi';
    box.innerHTML = `<div class="df-detail" aria-live="polite">
      <div class="df-d-head"><h3 class="df-h">${rangeName(r, from, to)} 자세히</h3><span class="num dim small">${fmtPrecise(A.start)} – ${fmtPrecise(B.end)} · ${(B.end - A.start).toFixed(1)}초</span></div>
      <div class="df-scores sm"><div class="df-card"><span class="df-k">음악 자체 난이도</span>${bandTag(music)}</div><div class="df-card accent"><span class="df-k">나의 체감 난이도</span>${bandTag(pers)}</div></div>
      <div class="df-d-grid">
        <div><h4>${pers >= 3.5 ? '왜 어려운가요?' : '이 구간은 어렵지 않아요 — 상대적으로 가장 부담되는 요소'}</h4>
          <ul class="df-why">${ex.reasons.map(x => `<li><b>${x.ko}</b> ${bandTag(x.personal)}<p>${esc(x.text)}</p><p class="df-easy">${icon('info')}쉽게 말하면: ${esc(x.simple)}</p></li>`).join('')}</ul>
          ${act.length > 1 ? `<p class="dim small">가장 어려운 마디는 ${barName(worst, r.unit)}(체감 ${worst.personal.toFixed(1)})예요. 위 설명은 이 마디의 실제 분석 값이에요.</p>` : ''}
          ${ex.weakHit.length ? `<h4>내가 어렵다고 한 요소와 관련</h4><ul class="df-why">${ex.weakHit.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>` : ''}</div>
        <div><h4>구간 특징</h4><ul class="df-facts">
          ${chords.length ? `<li><span>주요 코드</span><b>${chords.map(esc).join(' · ')}</b> ${badge('estimate')}</li>` : '<li><span>주요 코드</span><span class="dim">코드를 찾지 못했어요</span></li>'}
          ${midi && rh.length ? `<li><span>리듬</span><b>${rh.some(x => x.label === '복잡') ? '복잡' : rh.some(x => x.label === '보통') ? '보통' : '단순'}${rh.some(x => x.triplet) ? ' · 셋잇단음표 포함' : ''}</b> ${badge('midi')}</li>` : (!midi ? '<li><span>리듬</span><span class="dim">MP3 · WAV는 마디별 리듬을 평가하지 않아요</span></li>' : '')}
          <li><span>요소별 (음악 → 체감)</span><b class="num">${comps.slice(0, 4).map(c => `${COMPONENTS[c.k].ko} ${c.music.toFixed(1)}→${c.personal.toFixed(1)}`).join(' · ')}</b></li>
          ${ex.unavailable.length ? `<li><span>평가 불가</span><span class="dim">${ex.unavailable.map(u => esc(u.ko)).join(', ')} — ${midi ? '이 구간에 해당 데이터가 없어요' : 'MP3 · WAV에서는 알 수 없어요'}</span></li>` : ''}
        </ul>
        <h4>개선할 수 있는 요소</h4><ul class="df-tips">${tips.map(k => `<li>${esc(IMPROVE[k])}</li>`).join('')}</ul>
        <p class="dim small">※ 위 개선은 연습 · 편곡 때 참고하는 설명이에요. 자동 편곡은 아직 준비 중이라 지금은 바꿔 주지 않아요.</p>
        <h4>권장 연습 방법</h4><ol class="df-tips">${tips.map(k => `<li>${esc(TIPS[k])}</li>`).join('')}<li>A-B 반복으로 이 구간만 반복하면서, 익숙해지면 템포를 조금씩 올려요.</li></ol></div>
      </div>
      <div class="df-actions">
        <button class="btn btn-primary" type="button" data-act="play">${icon('play')}이 구간 재생</button>
        <button class="btn btn-secondary" type="button" data-act="loop">${icon('repeat')}A-B 반복 재생</button>
        <button class="btn btn-secondary" type="button" data-act="arrange">${icon('arrange')}Arrange로 보내기</button>
        <button class="btn btn-secondary" type="button" data-act="coach">${icon('coach')}AI Coach로 보내기</button>
      </div></div>`;
    const info = { from, to, a: A.start, b: B.end, music, personal: pers, reasons: ex.reasons.map(x => ({ k: x.k, ko: x.ko, music: x.music, personal: x.personal, text: x.text })) };
    $$('[data-act]', box).forEach(btn => btn.onclick = () => act1(btn.dataset.act, info, r));
  }

  function select(info) {
    const err = setSelection({ a: info.a, b: info.b });
    if (err) { toast(err); return false; }
    return true;
  }
  function act1(kind, info, r) {
    if (kind === 'play' || kind === 'loop') {
      if (!select(info)) return;
      attachSource();
      player.setRangeOnly(true); player.setLoop(kind === 'loop');
      player.seek(info.a); player.play();
      toast(kind === 'loop' ? `${fmtPrecise(info.a)}–${fmtPrecise(info.b)} 구간을 A-B 반복해요.` : `${fmtPrecise(info.a)}–${fmtPrecise(info.b)} 구간을 재생해요.`);
      return;
    }
    if (!select(info)) return;
    const p = cur(), focus = { ...info, label: rangeName(r, info.from, info.to), unit: r.unit, target: kind, profile: r.profile, source: r.source, at: Date.now() };
    setDifficulty({ ...(p.difficulty || {}), focus }, { silent: true });
    location.hash = kind === 'arrange' ? '#/arrange' : '#/coach';
  }

  offs.push(bus.on('session', () => { D.sel = null; D.cache = null; draw(); }));
  let seen = cur() && cur().analysis ? cur().analysis.createdAt : null;
  offs.push(bus.on('analysis', () => { const p = cur(), at = p && p.analysis ? p.analysis.createdAt : null; if (at !== seen) { seen = at; D.cache = null; draw(); } }));
  draw();
  return () => { offs.forEach(f => f()); offs = []; };
}
