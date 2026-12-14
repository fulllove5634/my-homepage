/* 작업 흐름 표시: Studio → Analysis → Arrange → AI Coach → Practice
   지금 어느 단계이고 다음에 무엇을 하면 되는지, 각 단계가 이용 가능한지 '준비 중'인지 함께 보여 줍니다. */
import { session } from '../store.js';
import { fmtPrecise, esc } from '../ui.js';

export const FLOW = [
  { id: 'studio', title: 'Studio', ko: '음악 불러오기 · 구간 선택' },
  { id: 'analysis', title: 'Analysis', ko: '음악 분석' },
  { id: 'arrange', title: 'Arrange', ko: '맞춤 편곡' },
  { id: 'coach', title: 'AI Coach', ko: '연주 코칭' },
  { id: 'practice', title: 'Practice', ko: '구간 연습' }
];

function state(id) {
  const p = session.project;
  if (id === 'studio') return p ? { label: p.selection ? '구간 선택됨' : '불러옴', tone: 'ok' } : { label: '시작', tone: 'now' };
  if (!p) return { label: '음원 필요', tone: 'wait' };
  if (id === 'analysis') return p.analysis ? { label: '분석 완료', tone: 'ok' } : { label: '분석 전', tone: 'now' };
  if (id === 'arrange') return p.kind === 'midi' ? (p.arrangements && p.arrangements.length ? { label: `편곡 ${p.arrangements.length}개`, tone: 'ok' } : { label: p.analysis ? '편곡 전' : '분석 필요', tone: 'now' }) : { label: '제안만', tone: 'soon' };
  if (id === 'coach') { const c = p.coaching; return p.analysis ? (c && !Array.isArray(c) && (c.plan || (c.history || []).length) ? { label: '코칭 저장됨', tone: 'ok' } : { label: '코칭 가능', tone: 'now' }) : { label: '분석 필요', tone: 'wait' }; }
  const c = p.coaching;
  if (id === 'practice') return c && !Array.isArray(c) && c.practice ? { label: '계획 있음', tone: 'ok' } : { label: p.selection ? '구간 반복 가능' : '구간 필요', tone: 'now' };
  return { label: '준비 중', tone: 'soon' };
}

export function nextHint() {
  const p = session.project;
  if (session.loading) return `'${session.loading.name}' 처리 중이에요.`;
  if (!p) return '먼저 Studio에서 음악 파일(MP3 · WAV · MIDI)을 불러오거나 예제 프로젝트를 열어 주세요.';
  if (!p.selection) return 'Studio에서 연습하거나 바꾸고 싶은 구간을 끌어서 선택해 두면, 이후 분석 · 편곡 · 코칭 · 연습 화면에서 같은 구간을 이어서 씁니다.';
  if (!p.savedAt) return `선택 구간 ${fmtPrecise(p.selection.a)}–${fmtPrecise(p.selection.b)}이 준비됐어요. 프로젝트를 저장하면 새로고침해도 이어서 작업할 수 있어요.`;
  if (!p.analysis) return `선택 구간 ${fmtPrecise(p.selection.a)}–${fmtPrecise(p.selection.b)}이 저장됐어요. 다음은 Analysis에서 음악 분석을 시작해 보세요.`;
  return `분석이 끝났어요. 선택 구간 ${fmtPrecise(p.selection.a)}–${fmtPrecise(p.selection.b)}의 코드 · 마디 정보는 편곡 · AI Coach · Practice 단계에서 이어서 써요. 다음은 AI Coach에서 맞춤 코칭을 받아 보세요.`;
}

export function flowBar(current) {
  return `<nav class="flowbar" aria-label="작업 흐름">
    <ol>${FLOW.map((f, i) => {
      const s = state(f.id), cur = f.id === current;
      return `<li class="fb-step${cur ? ' cur' : ''}" data-tone="${s.tone}">
        <a href="#/${f.id}" ${cur ? 'aria-current="step"' : ''}><span class="fb-no num">${i + 1}</span><span class="fb-txt"><b lang="en">${f.title}</b><small>${f.ko}</small></span><span class="fb-state">${s.label}</span></a>
      </li>`;
    }).join('')}</ol>
    <p class="fb-hint">${nextHint()}</p>
  </nav>`;
}

/* 다른 화면에서 현재 프로젝트와 선택 구간을 보여 주는 줄 */
export function sharedSelection(purpose) {
  const p = session.project;
  if (!p) return `<div class="shared-sel"><span class="dim">열린 음악 파일이 없어요.</span><span class="grow"></span><a class="btn btn-secondary btn-sm" href="#/studio">Studio에서 음악 불러오기</a></div>`;
  const s = p.selection;
  return `${handoff(p)}<div class="shared-sel">
    <span><span class="dim">프로젝트</span> <b>${esc(p.name)}</b></span>
    <span><span class="dim">${purpose || '선택 구간'}</span> ${s ? `<span class="num">${fmtPrecise(s.a)} – ${fmtPrecise(s.b)}</span> <span class="dim num">(${(s.b - s.a).toFixed(1)}초)</span>` : '<span class="dim">선택 안 됨 · 곡 전체</span>'}</span>
    <span class="grow"></span><a class="btn btn-ghost btn-sm" href="#/studio">${s ? 'Studio에서 구간 바꾸기' : 'Studio에서 구간 고르기'}</a>
  </div>`;
}

/* Analysis 난이도 화면에서 넘어온 구간 (STEP 05 맞춤 편곡 · STEP 06 코칭이 그대로 읽는 데이터). 값은 저장된 분석 결과이며 이 화면에서 새로 만들지 않습니다. */
function handoff(p) {
  const f = p.difficulty && p.difficulty.focus; if (!f) return '';
  return `<div class="shared-sel handoff" role="note"><span><span class="dim">난이도 분석에서 넘어온 구간</span> <b>${esc(f.label)}</b> <span class="num dim">${fmtPrecise(f.a)}–${fmtPrecise(f.b)}</span></span>
    <span>음악 <b class="num">${f.music.toFixed(1)}</b> · 체감 <b class="num">${f.personal.toFixed(1)}</b>/10</span>
    <span class="dim small">주된 이유: ${esc((f.reasons || []).slice(0, 2).map(r => r.ko).join(', ') || '—')}</span></div>`;
}
