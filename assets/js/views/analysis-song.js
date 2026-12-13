/* =========================================================
   Analysis — 음원 · MIDI 분석 영역 (STEP 03)
   - 분석 실행(진행률 · 단계 · 취소 · 다시 시도), 결과 요약 7개 지표, 곡 전체 / 선택 구간 전환
   - 파형 · 피아노롤 아래에 같은 시간축으로 마디 · 코드 · 반복 구조 · 음표 밀도 · 음량(세기) 레인
   - 레인을 누르면 그 마디로 재생 위치가 옮겨지고 오른쪽 패널에 마디 분석이 표시됨
   - 값마다 출처(실제 측정 · MIDI 계산 · 알고리즘 추정 · 사용자 입력 · 분석 불가)와 근거를 함께 표시
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, empty, toast, dialog, fmtPrecise } from '../ui.js';
import { session, bus, settings, setSetting } from '../store.js';
import { player } from '../player/player.js';
import { createTimeline } from '../ui/timeline.js';
import { attachSource, isProjectPlaying, setSelection, saveProject } from '../data/project.js';
import { runAnalysis, cancelAnalysis, analysisJob, setUserValue, effective, isStale } from '../analysis/run.js';
import { keyName, FN, FN_HELP, pcName } from '../analysis/music.js';
import { percentile, median } from '../analysis/dsp.js';

/* 화면 상태 (화면을 오가도 유지) */
export const A = { scope: 'all', bar: null, pid: null };

const SRC_TEXT = { measured: '실제 측정값', midi: 'MIDI 데이터 기반 계산값', estimate: '알고리즘 추정값', user: '사용자 입력값', na: '분석 불가' };
export const srcBadge = (src, text) => badge(src === 'estimate' ? 'estimate' : src, text || SRC_TEXT[src] || src);
export const TERMS = {
  bpm: { en: 'BPM', ko: '빠르기', help: '음악이 진행되는 빠르기 (1분에 오는 박의 수)' },
  key: { en: 'Key', ko: '조성', help: '곡의 중심이 되는 조성' },
  meter: { en: 'Time Signature', ko: '박자', help: '한 마디 안에 들어가는 박의 수와 단위' },
  dur: { en: 'Duration', ko: '길이', help: '처음부터 끝까지 재생 시간' },
  prog: { en: 'Main Progression', ko: '주요 코드 진행', help: '곡(구간) 앞부분에서 이어지는 코드 순서' },
  density: { en: 'Note Density', ko: '음표 밀도', help: '일정 구간에 등장하는 음표의 밀도' },
  dyn: { en: 'Dynamic Range', ko: '셈여림 범위', help: '음악에서 나타나는 소리 크기의 변화 범위' }
};
const FN_COLOR = { T: '#A78BFA', S: '#60A5FA', D: '#F472B6', X: '#FBBF24' };
const BLOCK_COLOR = ['#8B5CF6', '#38BDF8', '#F472B6', '#FBBF24', '#34D399', '#FB923C', '#818CF8', '#2DD4BF'];

const cur = () => session.project;
const an = () => (cur() && cur().analysis) || null;

/* ---------------- 구간 계산 ---------------- */
export function currentRange() {
  const p = cur(), a = an(); if (!p || !a) return null;
  if (A.bar != null && a.bars[A.bar]) { const b = a.bars[A.bar]; return { a: b.start, b: b.end, kind: 'bar', bar: b }; }
  if (A.scope === 'sel' && p.selection) return { a: p.selection.a, b: p.selection.b, kind: 'sel' };
  return { a: 0, b: a.input.duration, kind: 'all' };
}
const barsIn = (a, r) => a.bars.filter(b => b.end > r.a + 0.01 && b.start < r.b - 0.01);
const chordsIn = (a, r) => a.chords.filter(c => c.root != null && c.end > r.a + 0.01 && c.start < r.b - 0.01);
export const barAt = (a, t) => { let k = -1; a.bars.forEach((b, i) => { if (t >= b.start - 1e-3) k = i; }); return k >= 0 && t <= a.bars[k].end + 1e-3 ? k : null; };

/* 선택 구간만의 값 (곡 전체 값과 따로 계산 — 출처 표시도 함께) */
function scopeStats(a, r) {
  const len = Math.max(0.01, r.b - r.a);
  const out = {};
  // 빠르기
  if (a.kind === 'audio') {
    const bt = a.beats.filter(t => t >= r.a && t <= r.b);
    if (bt.length >= 5) { const ibi = median(bt.slice(1).map((t, i) => t - bt[i])); out.bpm = { value: Math.round(600 / ibi) / 10, src: 'estimate', note: `구간 안 박 ${bt.length}개 간격의 중앙값` }; }
    else out.bpm = { value: null, src: 'na', reason: '구간 안에서 찾은 박이 너무 적어요' };
  } else {
    const tc = a.tempoCurve, at = t => { let v = tc[0][1]; for (const [tt, b] of tc) if (tt <= t + 1e-6) v = b; return v; };
    const vals = [at(r.a), ...tc.filter(([t]) => t > r.a && t < r.b).map(x => x[1])];
    const lo = Math.min(...vals), hi = Math.max(...vals);
    out.bpm = { value: lo === hi ? Math.round(lo * 10) / 10 : `${Math.round(lo)}–${Math.round(hi)}`, src: 'midi', note: '파일 템포 기록값' };
  }
  out.dur = { value: fmtPrecise(len, 1), src: a.kind === 'midi' ? 'midi' : 'measured' };
  const ch = chordsIn(a, r); const seq = []; ch.forEach(c => { if (seq[seq.length - 1] !== c.label) seq.push(c.label); });
  out.prog = seq.length ? { value: seq.slice(0, 6).join(' → ') + (seq.length > 6 ? ' …' : ''), src: a.kind === 'midi' ? 'midi' : 'estimate' } : { value: null, src: 'na', reason: '코드를 찾지 못함' };
  if (a.kind === 'audio') {
    const on = (a.onsets || []).filter(t => t >= r.a && t < r.b).length;
    out.density = a.onsets ? { value: Math.round(on / len * 100) / 100, unit: '회/초', src: 'estimate' } : { value: null, src: 'na' };
    const lv = a.curves.loudness.filter(([t]) => t >= r.a && t <= r.b).map(x => x[1]).filter(v => v > -80);
    out.dyn = lv.length >= 3 ? { value: Math.round((percentile(lv, 0.95) - percentile(lv, 0.1)) * 10) / 10, unit: 'dB', src: 'measured', note: '0.5초 단위 음량의 상위 5% − 하위 10%' } : { value: null, src: 'na', reason: '구간이 너무 짧아요(1.5초 이상 필요)' };
  } else {
    const ns = session.media && session.media.midi ? session.media.midi.notes.filter(n => n.time >= r.a && n.time < r.b) : [];
    out.density = { value: Math.round(ns.length / len * 100) / 100, unit: '개/초', src: 'midi' };
    const v = ns.map(n => n.velocity);
    out.dyn = v.length >= 2 ? { value: Math.round(percentile(v, 0.95) - percentile(v, 0.05)), unit: '벨로시티', src: 'midi' } : { value: null, src: 'na', reason: '음표가 너무 적어요' };
  }
  return out;
}

/* ---------------- 지표 카드 ---------------- */
function metricCards(p, a) {
  const r = currentRange();
  const scoped = r.kind !== 'all';
  const st = scoped ? scopeStats(a, r) : null;
  const S = a.summary;
  const card = (id, { value, unit = '', src, sub = '', conf = null, editable = false, isUser = false, auto = null, reason = '' }) => {
    const t = TERMS[id], has = value != null && value !== '';
    return `<div class="metric${has ? ' has' : ''}" data-metric="${id}">
      <span class="metric-en" lang="en">${t.en}</span><span class="metric-ko">${t.ko}</span>
      <b class="metric-val num${String(value).length > 12 ? ' long' : ''}">${has ? esc(value) : '—'}${has && unit ? `<small>${esc(unit)}</small>` : ''}</b>
      ${sub ? `<span class="metric-sub">${sub}</span>` : ''}
      <span class="metric-foot">${srcBadge(has ? src : 'na')}${conf ? `<span class="conf" data-level="${conf.level}" title="${esc(conf.basis || '')}">신뢰도 ${esc(conf.label)}</span>` : ''}${!has && reason ? `<span class="dim">${esc(reason)}</span>` : ''}</span>
      <span class="metric-help">${esc(t.help)}</span>
      ${editable ? `<span class="metric-edit">${isUser ? `<button type="button" class="linkish" data-reset="${id}">자동값(${esc(auto ?? '없음')})으로</button>` : ''}<button type="button" class="linkish" data-edit="${id}">${icon('edit')}고치기</button></span>` : ''}
    </div>`;
  };
  // BPM
  const eb = effective(p, 'bpm');
  const bpmCard = scoped && !eb.isUser
    ? card('bpm', { value: st.bpm.value, unit: 'BPM', src: st.bpm.src, sub: st.bpm.note ? esc(st.bpm.note) : '', reason: st.bpm.reason })
    : card('bpm', { value: eb.isUser ? eb.user.value : S.bpm.value, unit: 'BPM', src: eb.isUser ? 'user' : S.bpm.src, conf: eb.isUser ? null : S.bpm.conf, reason: S.bpm.reason,
      sub: !eb.isUser && S.bpm.varies && S.bpm.range ? `곡 안에서 ${S.bpm.range[0]}~${S.bpm.range[1]} 사이로 바뀜` : !eb.isUser && S.bpm.alternatives && S.bpm.alternatives.length ? `다른 후보 ${S.bpm.alternatives.join(', ')}` : '',
      editable: true, isUser: eb.isUser, auto: S.bpm.value });
  // 조성
  const ek = effective(p, 'key');
  const kAuto = S.key.value ? `${S.key.short} · ${S.key.ko}` : null;
  const keyCard = card('key', { value: ek.isUser ? ek.user.text : kAuto, src: ek.isUser ? 'user' : S.key.src, conf: ek.isUser ? null : S.key.conf, reason: S.key.reason,
    sub: scoped ? '곡 전체 기준' : (!ek.isUser && S.key.fileKey ? `파일 조표 ${esc(S.key.fileKey)}` : ''), editable: true, isUser: ek.isUser, auto: S.key.short || null });
  // 박자
  const em = effective(p, 'meter');
  const meterCard = card('meter', { value: em.isUser ? em.user.value : S.meter.value, src: em.isUser ? 'user' : S.meter.src, conf: em.isUser ? null : S.meter.conf, reason: S.meter.reason,
    sub: scoped ? '곡 전체 기준' : (!em.isUser && S.meter.changes && S.meter.list ? `${[...new Set(S.meter.list)].join(' → ')}로 바뀜` : ''), editable: true, isUser: em.isUser, auto: S.meter.value });
  const durCard = scoped ? card('dur', { value: st.dur.value, src: st.dur.src, sub: `${fmtPrecise(r.a)} – ${fmtPrecise(r.b)}` }) : card('dur', { value: fmtPrecise(S.duration.value, 1), src: S.duration.src });
  const progCard = scoped ? card('prog', { value: st.prog.value, src: st.prog.src, reason: st.prog.reason })
    : card('prog', { value: S.progression.value ? S.progression.value.split(' → ').slice(0, 4).join(' → ') + (S.progression.value.split(' → ').length > 4 ? ' …' : '') : null, src: S.progression.src, conf: S.progression.conf, reason: S.progression.reason, sub: S.progression.top ? `많이 쓰인 코드 ${S.progression.top.map(esc).join(' · ')}` : '' });
  const denCard = scoped ? card('density', { value: st.density.value, unit: st.density.unit, src: st.density.src })
    : card('density', { value: S.density.value, unit: S.density.unit, src: S.density.src, conf: S.density.conf, reason: S.density.reason, sub: S.density.total ? `${a.kind === 'midi' ? '음표' : '음 시작'} ${S.density.total}개` : '' });
  const dynCard = scoped ? card('dyn', { value: st.dyn.value, unit: st.dyn.unit, src: st.dyn.src, reason: st.dyn.reason, sub: st.dyn.note ? esc(st.dyn.note) : '' })
    : card('dyn', { value: S.dynamics.value, unit: S.dynamics.unit, src: S.dynamics.src, conf: S.dynamics.conf, reason: S.dynamics.reason,
      sub: a.kind === 'midi' && S.dynamics.value != null ? `세기 ${S.dynamics.low}~${S.dynamics.high}${S.dynamics.changes && S.dynamics.changes.length ? ` · ${S.dynamics.changes.map(c => `${c.fromBar}~${c.toBar}마디 ${c.label}`).slice(0, 2).join(', ')}` : ''}` : a.kind === 'audio' && S.loudness ? `최대 ${S.loudness.peakDb ?? '—'} dBFS · 평균 ${S.loudness.rmsDb} dBFS` : '' });
  return `<div class="metrics an-metrics">${bpmCard}${keyCard}${meterCard}${durCard}${progCard}${denCard}${dynCard}</div>`;
}

/* ---------------- 사용자 수정 ---------------- */
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function parseKeyInput(s) {
  const m = /^\s*([A-Ga-g])([#b♯♭]?)\s*(m|min|minor|단조|major|maj|장조)?\s*$/.exec(s || '');
  if (!m) return null;
  const tonic = (PC[m[1].toUpperCase()] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0) + 12) % 12;
  const mode = m[3] && /^(m|min|minor|단조)$/.test(m[3]) ? 'minor' : 'major';
  const n = keyName(tonic, mode);
  return { tonic, mode, text: `${n.short} · ${n.ko}` };
}
async function editField(id) {
  const p = cur(), a = an(); if (!p || !a) return;
  const S = a.summary;
  if (id === 'bpm') {
    const r = await dialog({ title: '빠르기(BPM) 직접 입력', body: `<p>자동 분석값 <b>${S.bpm.value ?? '분석 불가'}</b>은 그대로 보관하고, 입력한 값을 따로 저장해요. 이후 편곡 · 연습 단계는 입력한 값을 우선 써요.</p>`,
      input: { label: 'BPM (20~300)', value: (p.analysisUser && p.analysisUser.bpm ? p.analysisUser.bpm.value : S.bpm.value) ?? '', validate: v => { const n = +v; return n >= 20 && n <= 300 ? null : '20~300 사이 숫자를 입력해 주세요.'; } },
      actions: [{ label: '저장', value: true, kind: 'primary' }] });
    if (r) { setUserValue('bpm', { value: Math.round(+r.input * 10) / 10 }); toast('빠르기를 사용자 입력값으로 저장했어요.'); }
  } else if (id === 'key') {
    const r = await dialog({ title: '조성 직접 입력', body: '<p>예) <b>C</b> (다장조), <b>Am</b> (가단조), <b>F#m</b>, <b>Bb</b>. 자동 분석값은 따로 보관돼요.</p>',
      input: { label: '조성', value: p.analysisUser && p.analysisUser.key ? p.analysisUser.key.text.split(' · ')[0] : (S.key.short || ''), validate: v => parseKeyInput(v) ? null : '예) C, Am, F#m, Bb 처럼 입력해 주세요.' },
      actions: [{ label: '저장', value: true, kind: 'primary' }] });
    if (r) { setUserValue('key', parseKeyInput(r.input)); toast('조성을 사용자 입력값으로 저장했어요.'); }
  } else if (id === 'meter') {
    const r = await dialog({ title: '박자 직접 입력', body: '<p>예) <b>4/4</b>, <b>3/4</b>, <b>6/8</b>. 마디선 위치는 다시 계산하지 않고 표시만 바뀌어요.</p>',
      input: { label: '박자', value: p.analysisUser && p.analysisUser.meter ? p.analysisUser.meter.value : (S.meter.value || ''), validate: v => /^\s*(\d{1,2})\s*\/\s*(1|2|4|8|16)\s*$/.test(v) && +v.split('/')[0] >= 1 ? null : '예) 4/4, 3/4, 6/8 처럼 입력해 주세요.' },
      actions: [{ label: '저장', value: true, kind: 'primary' }] });
    if (r) { setUserValue('meter', { value: r.input.replace(/\s/g, '') }); toast('박자를 사용자 입력값으로 저장했어요.'); }
  }
}

/* ---------------- 상태 영역 ---------------- */
function statusHtml(p) {
  const job = analysisJob(), a = p.analysis;
  const running = job && job.state === 'running' && job.projectId === p.id;
  if (running) {
    const pct = Math.round((job.progress || 0) * 100);
    return `<div class="an-run" role="status" aria-live="polite">
      <div class="an-run-top"><b>분석 중</b><span class="dim" data-an-stage>${esc(job.stage)}</span><span class="grow"></span><span class="num" data-an-pct>${pct}%</span>
        <button class="btn btn-ghost btn-sm" type="button" data-an-cancel>${icon('x')}취소</button></div>
      <div class="progress"><span data-an-bar style="width:${Math.max(3, pct)}%"></span></div>
      <p class="dim small">${icon('lock')}이 기기 브라우저 안에서만 계산해요. 파일은 외부 서버로 보내지 않아요.${job.worker ? '' : ' (이 브라우저는 백그라운드 계산을 지원하지 않아 화면이 잠시 느려질 수 있어요)'}</p>
    </div>`;
  }
  const msg = job && job.projectId === p.id && (job.state === 'error' || job.state === 'cancelled')
    ? `<div class="an-msg" data-tone="${job.state === 'error' ? 'err' : 'warn'}" role="alert">${icon(job.state === 'error' ? 'alert' : 'info')}<span>${job.state === 'error' ? `분석하지 못했어요. ${esc(job.message)}` : esc(job.message)}</span><button class="btn btn-secondary btn-sm" type="button" data-an-run>${icon('repeat')}다시 시도</button></div>` : '';
  if (!a) {
    return `${msg}<div class="an-intro">
      <div><b>${p.kind === 'midi' ? 'MIDI 음표 데이터를 정밀 분석해요' : '음원을 듣고 음악 요소를 분석해요'}</b>
      <p class="muted">${p.kind === 'midi' ? '템포 · 박자 · 조표 · 트랙은 파일에 기록된 값을 읽고, 코드 · 조성 · 마디별 음표 밀도 · 음역 · 동시에 울리는 음 · 음정 도약 · 리듬 · 세기를 실제 음표로 계산해요.' : '빠르기 · 박 위치 · 박자 · 조성 · 코드와 바뀌는 시점 · 음량과 셈여림 · 음표 밀도 · 반복 구조를 신호 처리로 추정해요. 악기를 완벽하게 분리하지 않으므로 값마다 신뢰도와 근거를 함께 보여 줘요.'}</p>
      <p class="dim small">${icon('lock')}브라우저 안에서만 계산하고 파일을 외부로 보내지 않아요. 보통 몇 초 안에 끝나요.</p></div>
      <button class="btn btn-primary btn-lg" type="button" data-an-run>${icon('analysis')}분석 시작</button>
    </div>`;
  }
  const notes = [];
  if (isStale(a)) notes.push(`<div class="an-msg" data-tone="warn">${icon('info')}<span>이전 버전 분석 엔진(${esc(a.engine)})의 결과예요. 다시 분석하면 최신 엔진으로 계산해요.</span></div>`);
  if (!p.savedAt) notes.push(`<div class="an-msg" data-tone="warn">${icon('info')}<span>저장하지 않은 프로젝트라 새로고침하면 분석 결과가 사라져요.</span><button class="btn btn-secondary btn-sm" type="button" data-an-save>${icon('save')}프로젝트 저장</button></div>`);
  return msg + notes.join('');
}

/* ---------------- 전문가 정보 ---------------- */
function expertHtml(a) {
  const S = a.summary, rows = [];
  const conf = (label, f) => f && f.conf ? `<tr><th>${label}</th><td>${srcBadge(f.src)} ${esc(f.conf.basis || '')}</td></tr>` : f && f.src === 'na' ? `<tr><th>${label}</th><td>${srcBadge('na')} ${esc(f.reason || '')}</td></tr>` : '';
  rows.push(conf('빠르기', S.bpm), conf('조성', S.key), conf('박자', S.meter), conf('코드 진행', S.progression), conf('음표 밀도', S.density), conf('셈여림 범위', S.dynamics));
  if (S.pitch) rows.push(conf('음역', S.pitch) .replace('</td>', S.pitch.lowName ? ` <b>${esc(S.pitch.lowName)}~${esc(S.pitch.highName)}</b></td>` : '</td>'));
  if (S.polyphony && S.polyphony.max != null) rows.push(`<tr><th>동시에 울리는 음</th><td>${srcBadge('midi')} 최대 ${S.polyphony.max}음 · 평균 ${S.polyphony.avg}음 (16분음표 간격으로 셈)</td></tr>`);
  const keyC = S.key.candidates ? `<p class="small"><b>조성 후보</b> ${S.key.candidates.map(c => `${esc(c.name)} <span class="dim num">${c.r}</span>`).join(' · ')}</p>` : '';
  const tchg = a.tempoChanges && a.tempoChanges.length > 1 ? `<p class="small"><b>템포 변화</b> ${a.tempoChanges.map(t => `${t.bar}마디 ${t.bpm} BPM`).join(' → ')}</p>` : '';
  const mchg = a.meterChanges && a.meterChanges.length > 1 ? `<p class="small"><b>박자 변화</b> ${a.meterChanges.map(t => `${t.bar}마디 ${t.meter}`).join(' → ')}</p>` : '';
  const tracks = a.tracks && a.tracks.length ? `<div class="table-wrap"><table class="table small"><thead><tr><th>트랙</th><th>악기</th><th>음표</th><th>음역</th><th>동시음</th><th>세기</th><th>역할(추정)</th></tr></thead><tbody>
    ${a.tracks.map(t => `<tr><td>${esc(t.name || `트랙 ${t.index + 1}`)}</td><td>${esc(t.instrument)}</td><td class="num">${t.noteCount}</td><td>${t.range ? `${esc(t.range.lowName)}~${esc(t.range.highName)}` : '—'}</td><td class="num">${t.polyphony ? `${t.polyphony.max} / ${t.polyphony.avg}` : '—'}</td><td class="num">${t.velocity.min}~${t.velocity.max}</td><td title="${esc(t.role.basis)}">${esc(t.role.value)}</td></tr>`).join('')}</tbody></table></div>` : '';
  const hands = a.hands ? `<p class="small"><b>오른손 · 왼손</b> ${srcBadge(a.hands.src)} ${esc(a.hands.basis)}</p>` : '';
  const struct = a.structure ? `<p class="small"><b>반복 구조</b> ${srcBadge(a.structure.src)} ${a.structure.blocks.map(b => `${b.label}(${b.bars[0]}~${b.bars[1]}마디)`).join(' ')} — ${esc(a.structure.conf.basis)} 같은 글자는 비슷한 부분이라는 뜻이며 전주 · 후렴 같은 이름은 붙이지 않아요.</p>` : `<p class="small"><b>반복 구조</b> ${srcBadge('na')} 마디가 8개 미만이거나 화성을 분석할 수 없어 계산하지 않았어요.</p>`;
  const methods = Object.entries(a.methods || {}).map(([k, v]) => `<li><b>${esc(k)}</b> ${esc(v)}</li>`).join('');
  return `<details class="an-expert"><summary>${icon('info')}전문가용 상세 정보 · 근거</summary>
    <div class="an-expert-body">
      <div class="table-wrap"><table class="table small an-why"><tbody>${rows.join('')}</tbody></table></div>
      ${keyC}${tchg}${mchg}${hands}${struct}${tracks}
      <p class="small"><b>계산 방법</b></p><ul class="small an-methods">${methods}</ul>
      <p class="dim small">엔진 ${esc(a.engine)} · ${a.source && a.source.worker ? '백그라운드(Worker)' : '메인 스레드'}에서 ${(a.elapsedMs / 1000).toFixed(1)}초 · ${new Date(a.createdAt).toLocaleString('ko-KR')}</p>
    </div></details>`;
}

/* ---------------- 본문 ---------------- */
export function mountSongAnalysis(host) {
  let tl = null, offs = [], lanes = null, lastKey = '';

  function draw() {
    if (tl) { tl.destroy(); tl = null; }
    const p = cur();
    if (!p || !session.media) {
      host.innerHTML = `<section class="surface block"><div class="surface-head"><h2>음원 · MIDI 분석</h2></div>
        ${empty({ ico: 'analysis', title: '분석할 음악 파일이 없어요', text: '<a href="#/studio">Studio</a>에서 MP3 · WAV · MIDI 파일을 불러오거나 예제를 열면 이곳에서 분석할 수 있어요.', compact: true })}</section>`;
      return;
    }
    if (A.pid !== p.id) { A.pid = p.id; A.bar = null; A.scope = p.selection ? 'sel' : 'all'; }
    if (A.scope === 'sel' && !p.selection) A.scope = 'all';
    const a = p.analysis, job = analysisJob();
    const running = job && job.state === 'running' && job.projectId === p.id;
    host.innerHTML = `
    <section class="surface block an-song">
      <div class="surface-head"><h2>음원 · MIDI 분석</h2>
        <span class="chip" data-tone="${running ? 'warn' : a ? 'ok' : 'idle'}">${running ? '분석 중' : a ? '분석 완료' : '분석 전'}</span>
        <span class="grow"></span>
        ${a && !running ? `<button class="btn btn-ghost btn-sm" type="button" data-an-run>${icon('repeat')}다시 분석</button>` : ''}
      </div>
      <div data-an-status>${statusHtml(p)}</div>
      ${a ? `
      <div class="an-scope">
        <div class="seg" role="group" aria-label="분석 범위">
          <button type="button" data-scope="all" aria-pressed="${A.scope === 'all' && A.bar == null}">곡 전체</button>
          <button type="button" data-scope="sel" aria-pressed="${A.scope === 'sel' && A.bar == null}" ${p.selection ? '' : 'disabled title="Studio나 아래 타임라인에서 구간을 끌어 선택하세요"'}>선택 구간${p.selection ? ` <span class="num">${fmtPrecise(p.selection.a)}–${fmtPrecise(p.selection.b)}</span>` : ''}</button>
          ${A.bar != null && a.bars[A.bar] ? `<button type="button" aria-pressed="true" data-scope="bar">${a.bars[A.bar].pickup ? '못갖춘마디' : `${a.bars[A.bar].i}마디`}</button>` : ''}
        </div>
        <span class="dim small">${A.bar != null ? '선택한 마디의 값이에요.' : A.scope === 'sel' ? '선택 구간만 따로 계산한 값이에요. 조성 · 박자는 곡 전체 기준이에요.' : '곡 전체를 분석한 값이에요.'}</span>
      </div>
      <div data-an-metrics>${metricCards(p, a)}</div>
      ${a.warnings && a.warnings.length ? `<ul class="an-warn">${a.warnings.map(w => `<li>${icon('info')}<span>${esc(w)}</span></li>`).join('')}</ul>` : ''}
      <div class="an-timeline">
        <div class="tl-host ${p.kind === 'midi' ? 'roll' : ''} an-tl" data-an-tl></div>
        <div class="lanes" data-lanes-wrap>
          <canvas class="lanes-cv" data-lanes tabindex="0" role="listbox" aria-label="분석 타임라인 — 누르면 그 마디로 이동, 좌우 화살표로 마디 이동"></canvas>
        </div>
        <div class="lanes-legend">${Object.keys(FN).map(k => `<span><i class="sw fn-${k}"></i>${FN[k]} · ${FN_HELP[k]}</span>`).join('')}
          <span class="dim">레인을 누르면 그 마디로 이동해요 · 같은 글자 구간은 비슷하게 반복되는 부분</span></div>
      </div>
      ${expertHtml(a)}` : ''}
    </section>`;
    bind(p, a);
  }

  function bind(p, a) {
    $$('[data-an-run]', host).forEach(b => b.onclick = () => runAnalysis());
    const c = $('[data-an-cancel]', host); if (c) c.onclick = () => cancelAnalysis();
    const sv = $('[data-an-save]', host); if (sv) sv.onclick = async () => { try { await saveProject(); toast('프로젝트와 분석 결과를 저장했어요.'); draw(); } catch (e) { toast(e.message); } };
    if (!a) return;
    $$('[data-scope]', host).forEach(b => b.onclick = () => { if (b.dataset.scope === 'bar') return; A.scope = b.dataset.scope; A.bar = null; refresh(); });
    bindMetricButtons();
    // 타임라인
    const m = session.media;
    tl = createTimeline($('[data-an-tl]', host), {
      kind: p.kind === 'audio' ? 'wave' : 'roll', duration: m.source.duration, waveform: m.waveform, midi: p.kind === 'midi' ? m.midi : null,
      bars: a.bars.length ? a.bars.filter(b => !b.pickup).map(b => ({ bar: b.i, time: b.start })) : null, muted: m.source.muted, follow: settings.follow,
      getSelection: () => cur() && cur().selection,
      getTime: () => isProjectPlaying() ? player.time() : (cur() ? cur().position : 0),
      onSeek: t => { seekTo(t); pickBar(barAt(a, t), false); },
      onSelect: sel => { setSelection(sel); A.scope = 'sel'; A.bar = null; },
      onNote: n => { session.selectedNote = n; bus.emit('panel'); },
      onFollow: v => setSetting('follow', v),
      onView: () => drawLanes()
    });
    const cv = $('[data-lanes]', host);
    lanes = { cv, ctx: cv.getContext('2d'), h: 0 };
    cv.addEventListener('click', e => {
      const v = tl.view(), r = cv.getBoundingClientRect(), x = e.clientX - r.left;
      if (x < v.gutter) return;
      const t = v.start + (x - v.gutter) / (v.width - v.gutter) * v.span;
      const k = barAt(a, t); seekTo(k != null ? a.bars[k].start : t); pickBar(k, true);
    });
    cv.addEventListener('keydown', e => {
      if (!a.bars.length) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const k = Math.max(0, Math.min(a.bars.length - 1, (A.bar ?? -1) + (e.key === 'ArrowRight' ? 1 : -1)));
        seekTo(a.bars[k].start); pickBar(k, false);
      } else if (e.key === 'Escape') { pickBar(null, false); }
    });
    new ResizeObserver(() => drawLanes()).observe($('[data-lanes-wrap]', host));
    drawLanes();
  }
  function bindMetricButtons() {
    $$('[data-edit]', host).forEach(b => b.onclick = () => editField(b.dataset.edit));
    $$('[data-reset]', host).forEach(b => b.onclick = () => { setUserValue(b.dataset.reset, null); toast('자동 분석값으로 되돌렸어요.'); });
  }
  function seekTo(t) {
    attachSource(); player.seek(t);
    if (cur()) cur().position = player.time();
    tl && tl.tick(player.time(), false);
  }
  function pickBar(k, openPanel) {
    A.bar = k;
    refresh();
    if (openPanel && k != null && matchMedia('(max-width:1199px)').matches) document.getElementById('panelBtn')?.click();
  }
  /* 지표 · 범위 버튼 · 레인 · 패널만 갱신 (타임라인은 그대로) */
  function refresh() {
    const p = cur(), a = an(); if (!p || !a || !$('[data-an-metrics]', host)) { draw(); return; }
    $('[data-an-metrics]', host).innerHTML = metricCards(p, a);
    bindMetricButtons();
    const segHost = $('.an-scope', host);
    if (segHost) {
      const tmp = document.createElement('div');
      // 범위 버튼만 다시 그림
      tmp.innerHTML = `<div class="seg" role="group" aria-label="분석 범위">
          <button type="button" data-scope="all" aria-pressed="${A.scope === 'all' && A.bar == null}">곡 전체</button>
          <button type="button" data-scope="sel" aria-pressed="${A.scope === 'sel' && A.bar == null}" ${p.selection ? '' : 'disabled title="Studio나 아래 타임라인에서 구간을 끌어 선택하세요"'}>선택 구간${p.selection ? ` <span class="num">${fmtPrecise(p.selection.a)}–${fmtPrecise(p.selection.b)}</span>` : ''}</button>
          ${A.bar != null && a.bars[A.bar] ? `<button type="button" aria-pressed="true" data-scope="bar">${a.bars[A.bar].pickup ? '못갖춘마디' : `${a.bars[A.bar].i}마디`}</button>` : ''}
        </div><span class="dim small">${A.bar != null ? '선택한 마디의 값이에요.' : A.scope === 'sel' ? '선택 구간만 따로 계산한 값이에요. 조성 · 박자는 곡 전체 기준이에요.' : '곡 전체를 분석한 값이에요.'}</span>`;
      segHost.innerHTML = tmp.innerHTML;
      $$('[data-scope]', host).forEach(b => b.onclick = () => { if (b.dataset.scope === 'bar') return; A.scope = b.dataset.scope; A.bar = null; refresh(); });
    }
    drawLanes(); tl && tl.redraw();
    bus.emit('panel');
  }

  /* ---------------- 분석 레인 ---------------- */
  function drawLanes() {
    const a = an(); if (!lanes || !tl || !a) return;
    const v = tl.view(), cv = lanes.cv, wrap = cv.parentElement;
    const kinds = [['bar', 18], ['chord', 30], ...(a.structure ? [['struct', 20]] : []), ['density', 34], ['level', 34]];
    const H = kinds.reduce((s, k) => s + k[1], 0) + 4;
    const W = Math.max(10, Math.round(wrap.getBoundingClientRect().width)), dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const g = lanes.ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const G = v.gutter, PW = Math.max(1, W - G), tx = t => G + (t - v.start) / v.span * PW;
    const t0 = v.start, t1 = v.start + v.span;
    g.fillStyle = '#0F1729'; g.fillRect(0, 0, W, H);
    g.font = '11px Inter, "Pretendard", system-ui, sans-serif'; g.textBaseline = 'middle';
    let y = 2;
    const label = (txt, yy, hh) => {
      if (G > 0) { g.fillStyle = '#131B2E'; g.fillRect(0, yy, G, hh); g.fillStyle = '#A8B3C7'; g.fillText(txt, 6, yy + hh / 2); }
      else { g.font = '10px Inter, system-ui, sans-serif'; const w = g.measureText(txt).width + 8; g.fillStyle = 'rgba(15,23,41,.82)'; g.fillRect(2, yy + 1, w, 13); g.fillStyle = '#A8B3C7'; g.fillText(txt, 6, yy + 7.5); g.font = '11px Inter, "Pretendard", system-ui, sans-serif'; }
    };
    const clip = (yy, hh) => { g.save(); g.beginPath(); g.rect(G, yy, PW, hh); g.clip(); };
    const range = currentRange();
    const maxDen = Math.max(0.01, ...a.bars.map(b => b.density || 0));
    for (const [kind, hh] of kinds) {
      clip(y, hh);
      if (kind === 'bar') {
        const every = Math.max(1, Math.ceil(a.bars.filter(b => b.end > t0 && b.start < t1).length / Math.max(1, PW / 34)));
        a.bars.forEach((b, i) => {
          if (b.end < t0 || b.start > t1) return;
          const x = tx(b.start), x2 = tx(b.end);
          if (i === A.bar) { g.fillStyle = 'rgba(139,92,246,.35)'; g.fillRect(x, y, x2 - x, H - y - 2); }
          g.fillStyle = 'rgba(148,163,184,.28)'; g.fillRect(Math.round(x), y, 1, H - y);
          if (!b.pickup && (b.i - 1) % every === 0) { g.fillStyle = '#A8B3C7'; g.fillText(String(b.i), x + 4, y + hh / 2); }
        });
      } else if (kind === 'chord') {
        for (const c of a.chords) {
          if (c.root == null || c.end < t0 || c.start > t1) continue;
          const x = tx(c.start), x2 = tx(c.end), w = Math.max(1, x2 - x - 1);
          g.fillStyle = FN_COLOR[c.fn] || '#64748B'; g.globalAlpha = 0.28; g.fillRect(x, y + 2, w, hh - 4);
          g.globalAlpha = 1; g.fillRect(x, y + 2, 2, hh - 4);
          if (w > g.measureText(c.label).width + 8) { g.fillStyle = '#F1F5F9'; g.font = '600 12px Inter, system-ui, sans-serif'; g.fillText(c.label, x + 6, y + hh / 2); g.font = '11px Inter, "Pretendard", system-ui, sans-serif'; }
        }
      } else if (kind === 'struct') {
        const letters = [...new Set(a.structure.blocks.map(b => b.label))];
        for (const b of a.structure.blocks) {
          if (b.end < t0 || b.start > t1) continue;
          const x = tx(b.start), x2 = tx(b.end);
          g.fillStyle = BLOCK_COLOR[letters.indexOf(b.label) % BLOCK_COLOR.length]; g.globalAlpha = 0.5; g.fillRect(x + 1, y + 3, Math.max(1, x2 - x - 2), hh - 6); g.globalAlpha = 1;
          if (x2 - x > 18) { g.fillStyle = '#F8FAFC'; g.fillText(b.label, x + 6, y + hh / 2); }
        }
      } else if (kind === 'density') {
        for (const b of a.bars) {
          if (b.end < t0 || b.start > t1) continue;
          const x = tx(b.start), x2 = tx(b.end), hgt = (hh - 6) * (b.density || 0) / maxDen;
          g.fillStyle = '#38BDF8'; g.globalAlpha = 0.65; g.fillRect(x + 1, y + hh - 3 - hgt, Math.max(1, x2 - x - 2), hgt); g.globalAlpha = 1;
        }
      } else if (kind === 'level') {
        g.strokeStyle = '#FBBF24'; g.lineWidth = 1.5; g.beginPath();
        if (a.kind === 'audio') {
          const pts = a.curves.loudness, lo = -60, hi = Math.max(-10, ...pts.map(p2 => p2[1]));
          let started = false;
          for (const [t, d] of pts) { if (t < t0 - 1 || t > t1 + 1) continue; const yy = y + hh - 3 - (hh - 6) * Math.max(0, Math.min(1, (d - lo) / (hi - lo))); if (!started) { g.moveTo(tx(t), yy); started = true; } else g.lineTo(tx(t), yy); }
        } else {
          let started = false;
          for (const b of a.bars) { if (!b.velocity || b.end < t0 || b.start > t1) continue; const yy = y + hh - 3 - (hh - 6) * b.velocity.avg / 127; if (!started) { g.moveTo(tx(b.start), yy); started = true; } else g.lineTo(tx(b.start), yy); g.lineTo(tx(b.end), yy); }
        }
        g.stroke();
      }
      g.restore();
      label({ bar: '마디', chord: '코드', struct: '반복', density: '음표 밀도', level: a.kind === 'audio' ? '음량' : '세기' }[kind], y, hh);
      g.fillStyle = 'rgba(148,163,184,.14)'; g.fillRect(0, y + hh, W, 1);
      y += hh;
    }
    // 선택 구간 · 재생 위치
    const p = cur();
    if (p && p.selection) { const xa = Math.max(G, tx(p.selection.a)), xb = Math.min(W, tx(p.selection.b)); if (xb > xa) { g.fillStyle = 'rgba(139,92,246,.14)'; g.fillRect(xa, 0, xb - xa, H); } }
    const t = isProjectPlaying() ? player.time() : (p ? p.position : 0), xp = tx(t);
    if (xp >= G && xp <= W) { g.fillStyle = '#F1F5F9'; g.fillRect(Math.round(xp) - 1, 0, 2, H); }
    cv.setAttribute('aria-valuetext', range ? `${fmtPrecise(range.a)}–${fmtPrecise(range.b)}` : '');
  }

  /* ---------------- 이벤트 ---------------- */
  function onJob() {
    const p = cur(); if (!p) return;
    const job = analysisJob();
    const key = job ? `${job.state}|${job.projectId}|${!!p.analysis}|${p.analysis && p.analysis.createdAt}` : `none|${!!p.analysis}`;
    if (key !== lastKey) { lastKey = key; draw(); bus.emit('panel'); return; }
    if (job && job.state === 'running') {
      const pct = Math.round((job.progress || 0) * 100);
      const s = $('[data-an-stage]', host), b = $('[data-an-bar]', host), pc = $('[data-an-pct]', host);
      if (s) s.textContent = job.stage; if (b) b.style.width = Math.max(3, pct) + '%'; if (pc) pc.textContent = pct + '%';
    }
  }
  offs.push(bus.on('analysis', onJob));
  offs.push(bus.on('session', () => { lastKey = ''; draw(); }));
  offs.push(bus.on('project', () => { if (an() && $('[data-an-metrics]', host)) refresh(); }));
  offs.push(bus.on('selection', () => { if (cur() && !cur().selection && A.scope === 'sel') A.scope = 'all'; if (an()) refresh(); }));
  offs.push(player.on(pl => { if (!tl) return; const ours = isProjectPlaying(); tl.tick(ours ? pl.time() : (cur() ? cur().position : 0), ours && pl.state === 'playing'); drawLanes(); }));
  const job = analysisJob(); lastKey = job && cur() ? `${job.state}|${job.projectId}|${!!cur().analysis}|${cur().analysis && cur().analysis.createdAt}` : `none|${!!(cur() && cur().analysis)}`;
  draw();
  return () => { offs.forEach(f => f()); offs = []; if (tl) tl.destroy(); tl = null; };
}

/* ---------------- 오른쪽 패널: 선택한 마디 · 구간 분석 ---------------- */
export function songPanel(el) {
  const p = cur(), a = an();
  if (!p || !a) {
    el.innerHTML = `<section class="psec">${empty({ ico: 'analysis', title: p ? '분석 전' : '열린 파일 없음', text: p ? '가운데 화면에서 분석 시작을 누르면 이곳에 마디 · 구간별 분석이 표시돼요.' : 'Studio에서 음악 파일을 불러와 주세요.', compact: true })}</section>`;
    return;
  }
  const r = currentRange(), bars = barsIn(a, r), chords = chordsIn(a, r), kv = a.summary.key.value;
  const title = r.kind === 'bar' ? (r.bar.pickup ? '못갖춘마디' : `${r.bar.i}마디`) : r.kind === 'sel' ? '선택 구간' : '곡 전체';
  const barRange = bars.length ? (bars[0].i === bars[bars.length - 1].i ? `${bars[0].i}마디` : `${bars[0].i}~${bars[bars.length - 1].i}마디`) : '—';
  // 음 구성 (마디 12음 분포 합)
  const pcs = new Array(12).fill(0); bars.forEach(b => (b.pcs || []).forEach((v, i) => { pcs[i] += v; }));
  const tot = pcs.reduce((s, v) => s + v, 0) || 1;
  const top = pcs.map((v, i) => [i, v / tot]).sort((x, y) => y[1] - x[1]).filter(z => z[1] > 0.04).slice(0, 6);
  const fnSet = [...new Set(chords.map(c => c.fn).filter(Boolean))];
  // 리듬 · 음악적 특징
  const midi = a.kind === 'midi';
  const agg = (f) => bars.map(f).filter(v => v != null);
  const rh = agg(b => b.rhythm), poly = agg(b => b.polyphony), leap = agg(b => b.leap), rng = agg(b => b.range), vel = agg(b => b.velocity);
  const avg = arr => arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length * 100) / 100 : null;
  const rows = [];
  if (midi) {
    const nc = bars.reduce((s, b) => s + (b.noteCount || 0), 0);
    rows.push(['음표 수', `${nc}개 · 박당 ${avg(bars.map(b => b.densityPerBeat || 0)) ?? '—'}개`, 'midi']);
    if (rng.length) { const lo = Math.min(...rng.map(x => x.low)), hi = Math.max(...rng.map(x => x.high)); rows.push(['음역', `${esc(rng.find(x => x.low === lo).lowName)} ~ ${esc(rng.find(x => x.high === hi).highName)} (${hi - lo}반음)`, 'midi']); }
    if (poly.length) rows.push(['동시에 울리는 음', `최대 ${Math.max(...poly.map(x => x.max))}음 · 평균 ${avg(poly.map(x => x.avg))}음`, 'midi']);
    if (leap.length) rows.push(['멜로디 음정 도약', `최대 ${Math.max(...leap.map(x => x.max))}반음 · 평균 ${avg(leap.map(x => x.avg))}반음 · 큰 도약(완전4도 이상) ${leap.reduce((s, x) => s + x.big, 0)}번`, 'midi']);
    if (vel.length) rows.push(['세기(벨로시티)', `${Math.min(...vel.map(x => x.min))}~${Math.max(...vel.map(x => x.max))} · 평균 ${Math.round(avg(vel.map(x => x.avg)))}`, 'midi']);
    const hs = bars.filter(b => b.hands); if (hs.length && a.hands) {
      const R = hs.reduce((s, b) => s + (b.hands.right.count || 0), 0), L = hs.reduce((s, b) => s + (b.hands.left.count || 0), 0);
      rows.push(['오른손 · 왼손', `오른손 ${R}음 · 왼손 ${L}음`, a.hands.src]);
    }
  } else {
    const on = (a.onsets || []).filter(t => t >= r.a && t < r.b).length;
    rows.push(['음 시작', `${on}번 · 초당 ${Math.round(on / Math.max(0.01, r.b - r.a) * 10) / 10}번`, 'estimate']);
    const e = agg(b => b.energyDb); if (e.length) rows.push(['평균 음량', `${Math.min(...e)} ~ ${Math.max(...e)} dBFS (마디 평균)`, 'measured']);
    if (a.summary.pitch && a.summary.pitch.lowName && r.kind === 'all') rows.push(['주요 음높이 범위', `${esc(a.summary.pitch.lowName)} ~ ${esc(a.summary.pitch.highName)}`, 'estimate']);
  }
  const rhythm = rh.length ? (() => {
    const sc = avg(rh.map(x => x.score)), lab = sc < 0.2 ? '단순' : sc < 0.45 ? '보통' : '복잡';
    return `<p><b>${lab}</b> <span class="dim num">(${sc})</span> · 엇박 ${Math.round(avg(rh.map(x => x.offbeat)) * 100)}% · 당김음 ${Math.round(avg(rh.map(x => x.syncopation)) * 100)}% · 음 간격 종류 ${Math.max(...rh.map(x => x.ioiKinds))}가지${rh.some(x => x.triplet) ? ' · 셋잇단 있음' : ''}</p>
      <p class="dim small">박을 12칸으로 나눠 박 사이(엇박)에서 시작하는 음, 박을 넘어 이어지는 음(당김음), 음 사이 간격의 종류를 세어 0~1로 합친 값이에요.</p>`;
  })() : midi ? '<p class="dim">이 구간에는 음표가 없어요.</p>' : `<p>${a.onsets ? '음 시작 간격만 측정했어요. 엇박 · 당김음 같은 세부 리듬은 MIDI에서만 계산해요.' : '—'}</p>`;
  const S = a.summary;
  el.innerHTML = `
  <section class="psec">
    <h3>${esc(title)}<span class="grow"></span>${r.kind === 'all' ? '' : `<button class="btn btn-ghost btn-sm" type="button" data-p-all>곡 전체 보기</button>`}</h3>
    <dl class="kv">
      <dt>시작 · 끝</dt><dd class="num">${fmtPrecise(r.a, 2)} – ${fmtPrecise(r.b, 2)}</dd>
      <dt>길이</dt><dd class="num">${(r.b - r.a).toFixed(2)}초 · ${barRange}</dd>
    </dl>
    <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
      <button class="btn btn-secondary btn-sm" type="button" data-p-play>${icon('play')}여기부터 재생</button>
      ${r.kind === 'bar' ? `<button class="btn btn-ghost btn-sm" type="button" data-p-sel>${icon('target')}이 마디를 구간으로 선택</button>` : ''}
    </div>
  </section>
  <section class="psec">
    <h3>코드 · 화성 기능<span class="grow"></span>${chords.length ? srcBadge(midi ? 'midi' : 'estimate') : srcBadge('na')}</h3>
    ${chords.length ? `<ul class="an-chords">${chords.slice(0, 24).map(c => `<li class="fn-${c.fn || 'X'}"><b>${esc(c.label)}</b><span>${esc(c.rn || '')}</span><small>${c.fn ? FN[c.fn] : ''}</small></li>`).join('')}${chords.length > 24 ? `<li class="more">외 ${chords.length - 24}개</li>` : ''}</ul>
      ${fnSet.length ? `<p class="small">${fnSet.map(f => `<i class="sw fn-${f}"></i>${FN[f]}: ${FN_HELP[f]}`).join('<br>')}</p>` : ''}
      <p class="dim small">로마숫자는 ${esc(S.key.text || '조성')} 기준이에요. ${midi ? '실제 음표 조합을 코드 사전과 맞춰 본 결과예요.' : '음원에서는 7화음 · 텐션을 3화음으로 단순화해서 보여 줘요.'}</p>`
      : `<p class="dim">${esc(S.progression.reason || '이 구간에서 코드를 찾지 못했어요.')}</p>`}
  </section>
  <section class="psec">
    <h3>음 구성<span class="grow"></span>${top.length ? srcBadge(midi ? 'midi' : 'estimate') : srcBadge('na')}</h3>
    ${top.length ? `<div class="pc-bars">${top.map(([pc, v]) => `<div><span>${esc(pcName(pc, kv))}</span><i style="--v:${Math.min(1, v * 3)}"></i><small class="num">${Math.round(v * 100)}%</small></div>`).join('')}</div>
      <p class="dim small">${midi ? '음표가 울린 길이' : '12음 에너지(크로마)'} 비율이에요. 많이 울린 음일수록 위에 있어요.</p>` : '<p class="dim">—</p>'}
  </section>
  <section class="psec">
    <h3>리듬 특징</h3>${rhythm}
  </section>
  <section class="psec">
    <h3>음악적 특징</h3>
    <dl class="kv">${rows.map(([k, v, src]) => `<dt>${esc(k)}</dt><dd>${v} ${srcBadge(src, src === 'midi' ? 'MIDI 계산' : src === 'measured' ? '측정' : src === 'estimate' ? '추정' : undefined)}</dd>`).join('')}</dl>
  </section>
  <section class="psec">
    <h3>근거와 신뢰도</h3>
    <ul class="why small">
      ${[['빠르기', S.bpm], ['조성', S.key], ['박자', S.meter], ['코드', S.progression]].map(([k, f]) => `<li><b>${k}</b> ${srcBadge(f.src)} ${f.conf ? `신뢰도 ${esc(f.conf.label)} — ${esc(f.conf.basis)}` : esc(f.reason || '')}</li>`).join('')}
    </ul>
    ${p.analysisUser && Object.keys(p.analysisUser).length ? `<p class="small">사용자 입력값: ${Object.entries(p.analysisUser).map(([k, v]) => `${TERMS[k] ? TERMS[k].ko : k} ${esc(v.text || v.value)}`).join(' · ')} (자동 분석값은 따로 보관)</p>` : ''}
  </section>`;
  const q = s => el.querySelector(s);
  q('[data-p-play]').onclick = () => { attachSource(); player.seek(r.a); player.play(); };
  const ps = q('[data-p-sel]'); if (ps) ps.onclick = () => { const err = setSelection({ a: r.a, b: r.b }); if (err) toast(err); else { A.scope = 'sel'; A.bar = null; toast('이 마디를 구간으로 선택했어요. 다른 화면에서도 이 구간을 이어서 써요.'); bus.emit('project'); } };
  const pa = q('[data-p-all]'); if (pa) pa.onclick = () => { A.bar = null; A.scope = 'all'; bus.emit('project'); };
}
